using HrApp.Api.Data;
using HrApp.Api.Dtos;
using HrApp.Api.Models;
using HrApp.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HrApp.Api.Controllers;

[ApiController]
[Route("api/lookups")]
[Authorize]
public class LookupsController : ControllerBase
{
    [HttpGet]
    public LookupsDto Get() => new(DataSeeder.Departments.Keys.ToList(), DataSeeder.Locations, DataSeeder.Departments);
}

[ApiController]
[Route("api/hr/dashboard")]
[Authorize(Roles = Roles.Hr)]
public class HrDashboardController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<HrDashboardDto> Get(CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.Today);
        var quarterStart = new DateOnly(today.Year, (today.Month - 1) / 3 * 3 + 1, 1);

        var employees = await db.Employees.AsNoTracking()
            .Select(e => new { e.Department, e.Status, e.JoinDate }).ToListAsync(ct);
        var todayRows = await db.Attendance.AsNoTracking().Where(a => a.Date == today)
            .Select(a => new { a.Status, a.WorkHours }).ToListAsync(ct);
        var pendingCount = await db.LeaveRequests.CountAsync(l => l.Status == LeaveStatus.Pending, ct);

        var recentPending = await db.LeaveRequests.AsNoTracking().Where(l => l.Status == LeaveStatus.Pending)
            .OrderBy(l => l.StartDate).Take(5).Select(QueryHelpers.LeaveProjection).ToListAsync(ct);
        var upcoming = await db.LeaveRequests.AsNoTracking()
            .Where(l => l.Status == LeaveStatus.Approved && l.EndDate >= today)
            .OrderBy(l => l.StartDate).Take(6).Select(QueryHelpers.LeaveProjection).ToListAsync(ct);

        return new HrDashboardDto(
            TotalEmployees: employees.Count,
            ActiveEmployees: employees.Count(e => e.Status is EmployeeStatus.Active or EmployeeStatus.Probation),
            OnLeaveToday: todayRows.Count(r => r.Status == AttendanceStatus.OnLeave),
            PendingLeaveRequests: pendingCount,
            NewHiresThisQuarter: employees.Count(e => e.JoinDate >= quarterStart),
            TodayAttendance: QueryHelpers.Summarize(todayRows.Select(r => (r.Status, r.WorkHours)).ToList()),
            Headcount: employees.Where(e => e.Status != EmployeeStatus.Inactive).GroupBy(e => e.Department)
                .Select(g => new LabelCount(g.Key, g.Count())).OrderByDescending(x => x.Count).ToList(),
            StatusBreakdown: employees.GroupBy(e => e.Status)
                .Select(g => new LabelCount(g.Key.ToString(), g.Count())).OrderByDescending(x => x.Count).ToList(),
            RecentPendingLeaves: recentPending,
            UpcomingLeaves: upcoming);
    }
}

[ApiController]
[Route("api/employees")]
[Authorize(Roles = Roles.Hr)]
public class EmployeesController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<PagedResult<EmployeeDto>> List([FromQuery] EmployeeQuery q, CancellationToken ct)
    {
        var page = await db.Employees.AsNoTracking().Filter(q).Sort(q).ToPagedAsync(q, ct);
        return new PagedResult<EmployeeDto>(page.Items.Select(EmployeeDto.From).ToList(), page.TotalCount, page.Page, page.PageSize);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<EmployeeDto>> Get(int id, CancellationToken ct)
    {
        var e = await db.Employees.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return e is null ? NotFound() : EmployeeDto.From(e);
    }

    [HttpPost]
    public async Task<ActionResult<EmployeeCreatedResponse>> Create(UpsertEmployeeRequest req, CancellationToken ct)
    {
        if (await EmailTaken(req.Email, null, ct)) return EmailConflict();

        var codes = await db.Employees.Select(e => e.EmployeeCode).ToListAsync(ct);
        var next = codes.Select(c => int.TryParse(c[3..], out var n) ? n : 1000).DefaultIfEmpty(1000).Max() + 1;
        var emp = new Employee
        {
            EmployeeCode = $"EMP{next}", FirstName = "", LastName = "", Email = "", Phone = "",
            Department = "", Position = "", Location = "",
        };
        Apply(emp, req);
        var tempPassword = $"Welcome@{Random.Shared.Next(1000, 9999)}";
        db.Employees.Add(emp);
        db.Users.Add(new AppUser
        {
            LoginId = emp.EmployeeCode, DisplayName = emp.FullName, Role = Roles.Employee,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(tempPassword), Employee = emp,
        });
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = emp.Id },
            new EmployeeCreatedResponse(EmployeeDto.From(emp), emp.EmployeeCode, tempPassword));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<EmployeeDto>> Update(int id, UpsertEmployeeRequest req, CancellationToken ct)
    {
        var emp = await db.Employees.FindAsync([id], ct);
        if (emp is null) return NotFound();
        if (await EmailTaken(req.Email, id, ct)) return EmailConflict();
        Apply(emp, req);
        var user = await db.Users.FirstOrDefaultAsync(u => u.EmployeeId == id, ct);
        if (user is not null) user.DisplayName = emp.FullName;
        await db.SaveChangesAsync(ct);
        return EmployeeDto.From(emp);
    }

    /// <summary>Soft delete: marks the employee inactive, which also blocks their login.</summary>
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Deactivate(int id, CancellationToken ct)
    {
        var emp = await db.Employees.FindAsync([id], ct);
        if (emp is null) return NotFound();
        emp.Status = EmployeeStatus.Inactive;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private Task<bool> EmailTaken(string email, int? exceptId, CancellationToken ct)
    {
        var normalized = email.Trim().ToLowerInvariant();
        return db.Employees.AnyAsync(e => e.Email.ToLower() == normalized && e.Id != exceptId, ct);
    }

    private ActionResult EmailConflict()
    {
        ModelState.AddModelError(nameof(UpsertEmployeeRequest.Email), "Another employee already uses this email.");
        return ValidationProblem(ModelState);
    }

    private static void Apply(Employee e, UpsertEmployeeRequest r)
    {
        e.FirstName = r.FirstName.Trim();
        e.LastName = r.LastName.Trim();
        e.Email = r.Email.Trim().ToLowerInvariant();
        e.Phone = r.Phone.Trim();
        e.Department = r.Department;
        e.Position = r.Position.Trim();
        e.ManagerName = string.IsNullOrWhiteSpace(r.ManagerName) ? null : r.ManagerName.Trim();
        e.Location = r.Location;
        e.DateOfBirth = r.DateOfBirth!.Value;
        e.JoinDate = r.JoinDate!.Value;
        e.Salary = r.Salary;
        e.EmploymentType = r.EmploymentType!.Value;
        e.Status = r.Status!.Value;
        e.AnnualLeaveQuota = r.AnnualLeaveQuota;
        e.SickLeaveQuota = r.SickLeaveQuota;
        e.CasualLeaveQuota = r.CasualLeaveQuota;
    }
}

[ApiController]
[Route("api/leaves")]
[Authorize(Roles = Roles.Hr)]
public class LeavesController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public Task<PagedResult<LeaveDto>> List([FromQuery] LeaveQuery q, CancellationToken ct) =>
        db.LeaveRequests.AsNoTracking().Filter(q).Sort(q).Select(QueryHelpers.LeaveProjection).ToPagedAsync(q, ct);

    [HttpPut("{id:int}/review")]
    public async Task<ActionResult<LeaveDto>> Review(int id, ReviewLeaveRequest req, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.Include(l => l.Employee).FirstOrDefaultAsync(l => l.Id == id, ct);
        if (leave is null) return NotFound();
        if (leave.Status != LeaveStatus.Pending)
            return Problem($"This request is already {leave.Status.ToString().ToLowerInvariant()}.", statusCode: StatusCodes.Status409Conflict);

        leave.Status = req.Decision!.Value;
        leave.ReviewComment = string.IsNullOrWhiteSpace(req.Comment) ? null : req.Comment.Trim();
        leave.ReviewedBy = User.Identity?.Name;
        leave.ReviewedOnUtc = DateTime.UtcNow;

        var today = DateOnly.FromDateTime(DateTime.Today);
        if (leave.Status == LeaveStatus.Approved)
        {
            // Mark already-recorded attendance days inside the leave as OnLeave.
            var days = await db.Attendance.Where(a => a.EmployeeId == leave.EmployeeId
                && a.Date >= leave.StartDate && a.Date <= leave.EndDate).ToListAsync(ct);
            days.ForEach(a => { a.Status = AttendanceStatus.OnLeave; a.CheckIn = null; a.CheckOut = null; a.WorkHours = 0; });
            if (leave.StartDate <= today && leave.EndDate >= today && leave.Employee.Status == EmployeeStatus.Active)
                leave.Employee.Status = EmployeeStatus.OnLeave;
        }
        await db.SaveChangesAsync(ct);
        return await db.LeaveRequests.AsNoTracking().Where(l => l.Id == id).Select(QueryHelpers.LeaveProjection).FirstAsync(ct);
    }
}

[ApiController]
[Route("api/attendance")]
[Authorize(Roles = Roles.Hr)]
public class AttendanceController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public Task<PagedResult<AttendanceDto>> List([FromQuery] AttendanceQuery q, CancellationToken ct) =>
        db.Attendance.AsNoTracking().Filter(q).Sort(q).Select(QueryHelpers.AttendanceProjection).ToPagedAsync(q, ct);

    [HttpGet("summary")]
    public async Task<AttendanceSummaryDto> Summary([FromQuery] AttendanceQuery q, CancellationToken ct)
    {
        var rows = await db.Attendance.AsNoTracking().Filter(q).Select(a => new { a.Status, a.WorkHours }).ToListAsync(ct);
        return QueryHelpers.Summarize(rows.Select(r => (r.Status, r.WorkHours)).ToList());
    }
}
