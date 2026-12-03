using System.Linq.Expressions;
using HrApp.Api.Dtos;
using HrApp.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace HrApp.Api.Services;

/// <summary>Reusable server-side paging, filtering, sorting and projection logic.</summary>
public static class QueryHelpers
{
    public static async Task<PagedResult<T>> ToPagedAsync<T>(this IQueryable<T> query, PageQuery q, CancellationToken ct)
    {
        var total = await query.CountAsync(ct);
        var items = await query.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToListAsync(ct);
        return new PagedResult<T>(items, total, q.Page, q.PageSize);
    }

    public static IOrderedQueryable<T> OrderByDir<T, TKey>(this IQueryable<T> q, Expression<Func<T, TKey>> key, bool desc) =>
        desc ? q.OrderByDescending(key) : q.OrderBy(key);

    /// <summary>Builds a LIKE pattern with wildcard characters escaped (SQLite LIKE is case-insensitive for ASCII).</summary>
    public static string LikePattern(string term) =>
        "%" + term.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";

    // ------------------------------------------------------------ Employees
    public static IQueryable<Employee> Filter(this IQueryable<Employee> q, EmployeeQuery f)
    {
        if (!string.IsNullOrWhiteSpace(f.Search))
        {
            var p = LikePattern(f.Search);
            q = q.Where(e => EF.Functions.Like(e.FirstName + " " + e.LastName, p, "\\")
                          || EF.Functions.Like(e.EmployeeCode, p, "\\")
                          || EF.Functions.Like(e.Email, p, "\\")
                          || EF.Functions.Like(e.Position, p, "\\"));
        }
        if (!string.IsNullOrWhiteSpace(f.Department)) q = q.Where(e => e.Department == f.Department);
        if (!string.IsNullOrWhiteSpace(f.Location)) q = q.Where(e => e.Location == f.Location);
        if (f.Status is { } s) q = q.Where(e => e.Status == s);
        if (f.EmploymentType is { } t) q = q.Where(e => e.EmploymentType == t);
        return q;
    }

    public static IQueryable<Employee> Sort(this IQueryable<Employee> q, PageQuery s) => (s.SortBy?.ToLowerInvariant()) switch
    {
        "name" or "fullname" => q.OrderByDir(e => e.FirstName, s.Desc).ThenBy(e => e.LastName),
        "department" => q.OrderByDir(e => e.Department, s.Desc).ThenBy(e => e.FirstName),
        "position" => q.OrderByDir(e => e.Position, s.Desc),
        "location" => q.OrderByDir(e => e.Location, s.Desc),
        "joindate" => q.OrderByDir(e => e.JoinDate, s.Desc),
        "salary" => q.OrderByDir(e => e.Salary, s.Desc),
        "status" => q.OrderByDir(e => e.Status, s.Desc),
        "employmenttype" => q.OrderByDir(e => e.EmploymentType, s.Desc),
        _ => q.OrderByDir(e => e.EmployeeCode, s.Desc),
    };

    // ------------------------------------------------------------ Leaves
    public static readonly Expression<Func<LeaveRequest, LeaveDto>> LeaveProjection = l => new LeaveDto(
        l.Id, l.EmployeeId, l.Employee.EmployeeCode, l.Employee.FirstName + " " + l.Employee.LastName,
        l.Employee.Department, l.Type, l.StartDate, l.EndDate, l.Days, l.Reason, l.Status, l.AppliedOnUtc,
        l.ReviewedBy, l.ReviewComment, l.ReviewedOnUtc);

    public static IQueryable<LeaveRequest> Filter(this IQueryable<LeaveRequest> q, LeaveQuery f)
    {
        var today = DateOnly.FromDateTime(DateTime.Today);
        if (!string.IsNullOrWhiteSpace(f.Search))
        {
            var p = LikePattern(f.Search);
            q = q.Where(l => EF.Functions.Like(l.Employee.FirstName + " " + l.Employee.LastName, p, "\\")
                          || EF.Functions.Like(l.Employee.EmployeeCode, p, "\\")
                          || EF.Functions.Like(l.Reason, p, "\\"));
        }
        if (f.Status is { } s) q = q.Where(l => l.Status == s);
        if (f.Type is { } t) q = q.Where(l => l.Type == t);
        if (!string.IsNullOrWhiteSpace(f.Department)) q = q.Where(l => l.Employee.Department == f.Department);
        if (f.From is { } from) q = q.Where(l => l.EndDate >= from);
        if (f.To is { } to) q = q.Where(l => l.StartDate <= to);
        if (f.When == "upcoming") q = q.Where(l => l.EndDate >= today);
        if (f.When == "past") q = q.Where(l => l.EndDate < today);
        return q;
    }

    public static IQueryable<LeaveRequest> Sort(this IQueryable<LeaveRequest> q, PageQuery s) => (s.SortBy?.ToLowerInvariant()) switch
    {
        "employeename" => q.OrderByDir(l => l.Employee.FirstName, s.Desc),
        "department" => q.OrderByDir(l => l.Employee.Department, s.Desc),
        "type" => q.OrderByDir(l => l.Type, s.Desc),
        "startdate" => q.OrderByDir(l => l.StartDate, s.Desc),
        "enddate" => q.OrderByDir(l => l.EndDate, s.Desc),
        "days" => q.OrderByDir(l => l.Days, s.Desc),
        "status" => q.OrderByDir(l => l.Status, s.Desc),
        "appliedon" or "appliedonutc" => q.OrderByDir(l => l.AppliedOnUtc, s.Desc),
        _ => q.OrderByDescending(l => l.AppliedOnUtc),
    };

    // ------------------------------------------------------------ Attendance
    public static readonly Expression<Func<AttendanceRecord, AttendanceDto>> AttendanceProjection = a => new AttendanceDto(
        a.Id, a.EmployeeId, a.Employee.EmployeeCode, a.Employee.FirstName + " " + a.Employee.LastName,
        a.Employee.Department, a.Date, a.CheckIn, a.CheckOut, a.WorkHours, a.Status);

    public static IQueryable<AttendanceRecord> Filter(this IQueryable<AttendanceRecord> q, AttendanceQuery f)
    {
        if (!string.IsNullOrWhiteSpace(f.Search))
        {
            var p = LikePattern(f.Search);
            q = q.Where(a => EF.Functions.Like(a.Employee.FirstName + " " + a.Employee.LastName, p, "\\")
                          || EF.Functions.Like(a.Employee.EmployeeCode, p, "\\"));
        }
        if (f.From is { } from) q = q.Where(a => a.Date >= from);
        if (f.To is { } to) q = q.Where(a => a.Date <= to);
        if (f.Status is { } s) q = q.Where(a => a.Status == s);
        if (!string.IsNullOrWhiteSpace(f.Department)) q = q.Where(a => a.Employee.Department == f.Department);
        return q;
    }

    public static IQueryable<AttendanceRecord> Sort(this IQueryable<AttendanceRecord> q, PageQuery s) => (s.SortBy?.ToLowerInvariant()) switch
    {
        "employeename" => q.OrderByDir(a => a.Employee.FirstName, s.Desc),
        "employeecode" => q.OrderByDir(a => a.Employee.EmployeeCode, s.Desc),
        "department" => q.OrderByDir(a => a.Employee.Department, s.Desc),
        "checkin" => q.OrderByDir(a => a.CheckIn, s.Desc),
        "checkout" => q.OrderByDir(a => a.CheckOut, s.Desc),
        "workhours" => q.OrderByDir(a => a.WorkHours, s.Desc),
        "status" => q.OrderByDir(a => a.Status, s.Desc),
        "date" => q.OrderByDir(a => a.Date, s.Desc).ThenBy(a => a.Employee.EmployeeCode),
        _ => q.OrderByDescending(a => a.Date).ThenBy(a => a.Employee.EmployeeCode),
    };

    public static AttendanceSummaryDto Summarize(IReadOnlyCollection<(AttendanceStatus Status, double Hours)> rows)
    {
        int C(AttendanceStatus s) => rows.Count(r => r.Status == s);
        var present = C(AttendanceStatus.Present); var late = C(AttendanceStatus.Late);
        var half = C(AttendanceStatus.HalfDay); var wfh = C(AttendanceStatus.WorkFromHome);
        var absent = C(AttendanceStatus.Absent); var leave = C(AttendanceStatus.OnLeave);
        var workingDays = rows.Count - leave;
        var rate = workingDays == 0 ? 0 : Math.Round((present + late + wfh + half * 0.5) * 100.0 / workingDays, 1);
        var worked = rows.Where(r => r.Hours > 0).ToList();
        var avg = worked.Count == 0 ? 0 : Math.Round(worked.Average(r => r.Hours), 1);
        return new AttendanceSummaryDto(present, late, half, wfh, absent, leave, rate, avg);
    }
}
