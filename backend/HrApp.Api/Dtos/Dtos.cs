using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using HrApp.Api.Data;
using HrApp.Api.Models;

namespace HrApp.Api.Dtos;

// ---------------------------------------------------------------- Common
public record PagedResult<T>(IReadOnlyList<T> Items, int TotalCount, int Page, int PageSize)
{
    public int TotalPages => PageSize == 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);
}

public class PageQuery
{
    [Range(1, 100_000)] public int Page { get; set; } = 1;
    [Range(1, 100)] public int PageSize { get; set; } = 10;
    [MaxLength(30)] public string? SortBy { get; set; }
    [RegularExpression("^(?i)(asc|desc)$", ErrorMessage = "SortDir must be 'asc' or 'desc'.")]
    public string SortDir { get; set; } = "asc";
    [MaxLength(100)] public string? Search { get; set; }
    public bool Desc => SortDir.Equals("desc", StringComparison.OrdinalIgnoreCase);
}

// ---------------------------------------------------------------- Auth
public partial class LoginRequest : IValidatableObject
{
    [Required, RegularExpression("^(HR|Employee)$", ErrorMessage = "Login type must be 'HR' or 'Employee'.")]
    public string LoginType { get; set; } = string.Empty;

    [Required(ErrorMessage = "Username / Employee ID is required."), StringLength(50, MinimumLength = 3)]
    public string LoginId { get; set; } = string.Empty;

    [Required(ErrorMessage = "Password is required."), StringLength(64, MinimumLength = 6)]
    public string Password { get; set; } = string.Empty;

    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (LoginType == Roles.Employee && !EmpCodeRegex().IsMatch(LoginId.Trim()))
            yield return new ValidationResult("Employee ID must look like EMP1001.", [nameof(LoginId)]);
        if (LoginType == Roles.Hr && !UsernameRegex().IsMatch(LoginId.Trim()))
            yield return new ValidationResult("Username may only contain letters, numbers, dots and underscores.", [nameof(LoginId)]);
    }

    [GeneratedRegex("^(?i)EMP\\d{4}$")] private static partial Regex EmpCodeRegex();
    [GeneratedRegex("^[A-Za-z0-9._]{3,50}$")] private static partial Regex UsernameRegex();
}

public record UserInfo(int Id, string LoginId, string DisplayName, string Role, int? EmployeeId);
public record LoginResponse(string Token, DateTime ExpiresAtUtc, UserInfo User);

public class ChangePasswordRequest
{
    [Required(ErrorMessage = "Current password is required.")]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required, StringLength(64, MinimumLength = 8, ErrorMessage = "New password must be 8–64 characters.")]
    [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$",
        ErrorMessage = "New password needs an uppercase letter, a lowercase letter, a digit and a symbol.")]
    public string NewPassword { get; set; } = string.Empty;

    [Required, Compare(nameof(NewPassword), ErrorMessage = "Passwords do not match.")]
    public string ConfirmPassword { get; set; } = string.Empty;
}

// ---------------------------------------------------------------- Employees
public record EmployeeDto(
    int Id, string EmployeeCode, string FirstName, string LastName, string FullName, string Email, string Phone,
    string Department, string Position, string? ManagerName, string Location, DateOnly DateOfBirth, DateOnly JoinDate,
    decimal Salary, EmploymentType EmploymentType, EmployeeStatus Status,
    int AnnualLeaveQuota, int SickLeaveQuota, int CasualLeaveQuota)
{
    public static EmployeeDto From(Employee e) => new(
        e.Id, e.EmployeeCode, e.FirstName, e.LastName, e.FirstName + " " + e.LastName, e.Email, e.Phone,
        e.Department, e.Position, e.ManagerName, e.Location, e.DateOfBirth, e.JoinDate, e.Salary,
        e.EmploymentType, e.Status, e.AnnualLeaveQuota, e.SickLeaveQuota, e.CasualLeaveQuota);
}

public class EmployeeQuery : PageQuery
{
    [MaxLength(50)] public string? Department { get; set; }
    public EmployeeStatus? Status { get; set; }
    public EmploymentType? EmploymentType { get; set; }
    [MaxLength(50)] public string? Location { get; set; }
}

public class UpsertEmployeeRequest : IValidatableObject
{
    private const string NamePattern = @"^[A-Za-z][A-Za-z' -]*$";

    [Required, StringLength(50, MinimumLength = 2), RegularExpression(NamePattern, ErrorMessage = "First name may only contain letters, spaces, hyphens and apostrophes.")]
    public string FirstName { get; set; } = string.Empty;

    [Required, StringLength(50, MinimumLength = 2), RegularExpression(NamePattern, ErrorMessage = "Last name may only contain letters, spaces, hyphens and apostrophes.")]
    public string LastName { get; set; } = string.Empty;

    [Required, EmailAddress, StringLength(120)]
    public string Email { get; set; } = string.Empty;

    [Required, RegularExpression(@"^\+?[0-9 ()-]{7,20}$", ErrorMessage = "Phone must be 7–20 digits; +, spaces, () and - are allowed.")]
    public string Phone { get; set; } = string.Empty;

    [Required] public string Department { get; set; } = string.Empty;
    [Required, StringLength(80, MinimumLength = 2)] public string Position { get; set; } = string.Empty;
    [StringLength(80)] public string? ManagerName { get; set; }
    [Required] public string Location { get; set; } = string.Empty;
    [Required] public DateOnly? DateOfBirth { get; set; }
    [Required] public DateOnly? JoinDate { get; set; }
    [Range(10_000, 1_000_000, ErrorMessage = "Salary must be between 10,000 and 1,000,000.")] public decimal Salary { get; set; }
    [Required] public EmploymentType? EmploymentType { get; set; }
    [Required] public EmployeeStatus? Status { get; set; }
    [Range(0, 40)] public int AnnualLeaveQuota { get; set; } = 18;
    [Range(0, 30)] public int SickLeaveQuota { get; set; } = 10;
    [Range(0, 20)] public int CasualLeaveQuota { get; set; } = 8;

    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        var today = DateOnly.FromDateTime(DateTime.Today);
        if (!DataSeeder.Departments.ContainsKey(Department))
            yield return new ValidationResult("Unknown department.", [nameof(Department)]);
        if (!DataSeeder.Locations.Contains(Location))
            yield return new ValidationResult("Unknown location.", [nameof(Location)]);
        if (DateOfBirth is { } dob && (dob > today.AddYears(-18) || dob < today.AddYears(-70)))
            yield return new ValidationResult("Employee must be between 18 and 70 years old.", [nameof(DateOfBirth)]);
        if (JoinDate is { } jd && jd > today.AddDays(90))
            yield return new ValidationResult("Join date cannot be more than 90 days in the future.", [nameof(JoinDate)]);
        if (JoinDate is { } j && DateOfBirth is { } d && j < d.AddYears(18))
            yield return new ValidationResult("Join date must be after the employee turned 18.", [nameof(JoinDate)]);
    }
}

public record EmployeeCreatedResponse(EmployeeDto Employee, string LoginId, string TemporaryPassword);

// ---------------------------------------------------------------- Leaves
public record LeaveDto(
    int Id, int EmployeeId, string EmployeeCode, string EmployeeName, string Department, LeaveType Type,
    DateOnly StartDate, DateOnly EndDate, int Days, string Reason, LeaveStatus Status, DateTime AppliedOnUtc,
    string? ReviewedBy, string? ReviewComment, DateTime? ReviewedOnUtc);

public class LeaveQuery : PageQuery
{
    public LeaveStatus? Status { get; set; }
    public LeaveType? Type { get; set; }
    [MaxLength(50)] public string? Department { get; set; }
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    /// <summary>upcoming = ends today or later, past = ended before today.</summary>
    [RegularExpression("^(upcoming|past)$")] public string? When { get; set; }
}

public class ApplyLeaveRequest : IValidatableObject
{
    [Required] public LeaveType? Type { get; set; }
    [Required] public DateOnly? StartDate { get; set; }
    [Required] public DateOnly? EndDate { get; set; }
    [Required, StringLength(500, MinimumLength = 10, ErrorMessage = "Reason must be 10–500 characters.")]
    public string Reason { get; set; } = string.Empty;

    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (StartDate is not { } s || EndDate is not { } e) yield break;
        var today = DateOnly.FromDateTime(DateTime.Today);
        if (s < today) yield return new ValidationResult("Start date cannot be in the past.", [nameof(StartDate)]);
        if (e < s) yield return new ValidationResult("End date must be on or after the start date.", [nameof(EndDate)]);
        else if (e.DayNumber - s.DayNumber > 30) yield return new ValidationResult("A single request cannot exceed 31 days.", [nameof(EndDate)]);
        else if (Services.LeaveCalculator.BusinessDays(s, e) == 0)
            yield return new ValidationResult("The selected range contains only weekend days.", [nameof(EndDate)]);
        if (s > today.AddDays(365)) yield return new ValidationResult("Leave can be planned at most one year ahead.", [nameof(StartDate)]);
    }
}

public class ReviewLeaveRequest : IValidatableObject
{
    [Required] public LeaveStatus? Decision { get; set; }
    [StringLength(300)] public string? Comment { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (Decision is not (LeaveStatus.Approved or LeaveStatus.Rejected))
            yield return new ValidationResult("Decision must be Approved or Rejected.", [nameof(Decision)]);
        if (Decision == LeaveStatus.Rejected && (Comment?.Trim().Length ?? 0) < 5)
            yield return new ValidationResult("Please give a reason (at least 5 characters) when rejecting.", [nameof(Comment)]);
    }
}

public record LeaveBalanceDto(LeaveType Type, int Quota, int Used, int Pending, int Remaining);

// ---------------------------------------------------------------- Attendance
public record AttendanceDto(
    int Id, int EmployeeId, string EmployeeCode, string EmployeeName, string Department, DateOnly Date,
    TimeOnly? CheckIn, TimeOnly? CheckOut, double WorkHours, AttendanceStatus Status);

public class AttendanceQuery : PageQuery
{
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    public AttendanceStatus? Status { get; set; }
    [MaxLength(50)] public string? Department { get; set; }
}

public record AttendanceSummaryDto(int Present, int Late, int HalfDay, int WorkFromHome, int Absent, int OnLeave, double AttendanceRate, double AverageHours);

// ---------------------------------------------------------------- Dashboards
public record LabelCount(string Label, int Count);

public record HrDashboardDto(
    int TotalEmployees, int ActiveEmployees, int OnLeaveToday, int PendingLeaveRequests, int NewHiresThisQuarter,
    AttendanceSummaryDto TodayAttendance, IReadOnlyList<LabelCount> Headcount, IReadOnlyList<LabelCount> StatusBreakdown,
    IReadOnlyList<LeaveDto> RecentPendingLeaves, IReadOnlyList<LeaveDto> UpcomingLeaves);

public record EmployeeDashboardDto(
    EmployeeDto Profile, IReadOnlyList<LeaveBalanceDto> LeaveBalances, AttendanceSummaryDto MonthAttendance,
    AttendanceDto? Today, IReadOnlyList<LeaveDto> UpcomingLeaves, IReadOnlyList<AttendanceDto> RecentAttendance,
    int YearsOfService);

public record LookupsDto(IReadOnlyList<string> Departments, IReadOnlyList<string> Locations,
    IReadOnlyDictionary<string, string[]> Positions);
