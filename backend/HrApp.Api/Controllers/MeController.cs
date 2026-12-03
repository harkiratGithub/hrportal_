using HrApp.Api.Data;
using HrApp.Api.Dtos;
using HrApp.Api.Models;
using HrApp.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HrApp.Api.Controllers;

/// <summary>Employee self-service. Every query is scoped to the employee id in the JWT, never to a client-supplied id.</summary>
[ApiController]
[Route("api/me")]
[Authorize(Roles = Roles.Employee)]
public class MeController(AppDbContext db) : ControllerBase
{
    private int EmployeeId => User.EmployeeIdOf() ?? throw new UnauthorizedAccessException();

    [HttpGet("dashboard")]
    public async Task<ActionResult<EmployeeDashboardDto>> Dashboard(CancellationToken ct)
    {
        var emp = await db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == EmployeeId, ct);
        if (emp is null) return NotFound();

        var today = DateOnly.FromDateTime(DateTime.Today);
        var monthStart = new DateOnly(today.Year, today.Month, 1);

        var monthRows = await db.Attendance.AsNoTracking()
            .Where(a => a.EmployeeId == emp.Id && a.Date >= monthStart && a.Date <= today)
            .Select(a => new { a.Status, a.WorkHours }).ToListAsync(ct);

        var recent = await db.Attendance.AsNoTracking().Where(a => a.EmployeeId == emp.Id)
            .OrderByDescending(a => a.Date).Take(7).Select(QueryHelpers.AttendanceProjection).ToListAsync(ct);

        var upcoming = await db.LeaveRequests.AsNoTracking()
            .Where(l => l.EmployeeId == emp.Id && l.EndDate >= today && (l.Status == LeaveStatus.Approved || l.Status == LeaveStatus.Pending))
            .OrderBy(l => l.StartDate).Select(QueryHelpers.LeaveProjection).ToListAsync(ct);

        var years = today.Year - emp.JoinDate.Year - (today.DayOfYear < emp.JoinDate.DayOfYear ? 1 : 0);
        return new EmployeeDashboardDto(
            EmployeeDto.From(emp), await Balances(emp, ct),
            QueryHelpers.Summarize(monthRows.Select(r => (r.Status, r.WorkHours)).ToList()),
            recent.FirstOrDefault(r => r.Date == today), upcoming, recent, Math.Max(0, years));
    }

    [HttpGet("leave-balances")]
    public async Task<ActionResult<IReadOnlyList<LeaveBalanceDto>>> LeaveBalances(CancellationToken ct)
    {
        var emp = await db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == EmployeeId, ct);
        return emp is null ? NotFound() : Ok(await Balances(emp, ct));
    }

    [HttpGet("attendance")]
    public Task<PagedResult<AttendanceDto>> Attendance([FromQuery] AttendanceQuery q, CancellationToken ct) =>
        db.Attendance.AsNoTracking().Where(a => a.EmployeeId == EmployeeId)
            .Filter(q).Sort(q).Select(QueryHelpers.AttendanceProjection).ToPagedAsync(q, ct);

    [HttpGet("attendance/summary")]
    public async Task<AttendanceSummaryDto> AttendanceSummary([FromQuery] AttendanceQuery q, CancellationToken ct)
    {
        var rows = await db.Attendance.AsNoTracking().Where(a => a.EmployeeId == EmployeeId)
            .Filter(q).Select(a => new { a.Status, a.WorkHours }).ToListAsync(ct);
        return QueryHelpers.Summarize(rows.Select(r => (r.Status, r.WorkHours)).ToList());
    }

    [HttpGet("leaves")]
    public Task<PagedResult<LeaveDto>> Leaves([FromQuery] LeaveQuery q, CancellationToken ct) =>
        db.LeaveRequests.AsNoTracking().Where(l => l.EmployeeId == EmployeeId)
            .Filter(q).Sort(q).Select(QueryHelpers.LeaveProjection).ToPagedAsync(q, ct);

    [HttpPost("leaves")]
    public async Task<ActionResult<LeaveDto>> Apply(ApplyLeaveRequest req, CancellationToken ct)
    {
        var emp = await db.Employees.FirstOrDefaultAsync(e => e.Id == EmployeeId, ct);
        if (emp is null) return NotFound();

        var start = req.StartDate!.Value;
        var end = req.EndDate!.Value;
        var type = req.Type!.Value;
        var days = LeaveCalculator.BusinessDays(start, end);

        var overlaps = await db.LeaveRequests.AnyAsync(l => l.EmployeeId == emp.Id
            && (l.Status == LeaveStatus.Pending || l.Status == LeaveStatus.Approved)
            && l.StartDate <= end && l.EndDate >= start, ct);
        if (overlaps)
        {
            ModelState.AddModelError(nameof(req.StartDate), "These dates overlap with another pending or approved leave.");
            return ValidationProblem(ModelState);
        }

        if (type != LeaveType.Unpaid)
        {
            var balance = (await Balances(emp, ct)).First(b => b.Type == type);
            var available = balance.Remaining - balance.Pending;
            if (days > available)
            {
                ModelState.AddModelError(nameof(req.Type), $"Not enough {type} leave: {days} day(s) requested, {available} available (after pending requests).");
                return ValidationProblem(ModelState);
            }
        }

        var leave = new LeaveRequest
        {
            EmployeeId = emp.Id, Type = type, StartDate = start, EndDate = end, Days = days,
            Reason = req.Reason.Trim(), Status = LeaveStatus.Pending, AppliedOnUtc = DateTime.UtcNow,
        };
        db.LeaveRequests.Add(leave);
        await db.SaveChangesAsync(ct);
        return await db.LeaveRequests.AsNoTracking().Where(l => l.Id == leave.Id).Select(QueryHelpers.LeaveProjection).FirstAsync(ct);
    }

    [HttpPost("leaves/{id:int}/cancel")]
    public async Task<IActionResult> Cancel(int id, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id && l.EmployeeId == EmployeeId, ct);
        if (leave is null) return NotFound();
        if (leave.Status != LeaveStatus.Pending)
            return Problem("Only pending requests can be cancelled.", statusCode: StatusCodes.Status409Conflict);
        leave.Status = LeaveStatus.Cancelled;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private async Task<IReadOnlyList<LeaveBalanceDto>> Balances(Employee emp, CancellationToken ct)
    {
        var yearStart = new DateOnly(DateTime.Today.Year, 1, 1);
        var yearEnd = new DateOnly(DateTime.Today.Year, 12, 31);
        var rows = await db.LeaveRequests.AsNoTracking()
            .Where(l => l.EmployeeId == emp.Id && l.StartDate >= yearStart && l.StartDate <= yearEnd
                        && (l.Status == LeaveStatus.Approved || l.Status == LeaveStatus.Pending))
            .Select(l => new { l.Type, l.Status, l.Days }).ToListAsync(ct);

        return Enum.GetValues<LeaveType>().Select(t =>
        {
            var used = rows.Where(r => r.Type == t && r.Status == LeaveStatus.Approved).Sum(r => r.Days);
            var pending = rows.Where(r => r.Type == t && r.Status == LeaveStatus.Pending).Sum(r => r.Days);
            var quota = t == LeaveType.Unpaid ? 0 : LeaveCalculator.Quota(emp, t);
            return new LeaveBalanceDto(t, quota, used, pending, t == LeaveType.Unpaid ? 0 : Math.Max(0, quota - used));
        }).ToList();
    }
}
