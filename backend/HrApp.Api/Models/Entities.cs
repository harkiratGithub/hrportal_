namespace HrApp.Api.Models;

public static class Roles
{
    public const string Hr = "HR";
    public const string Employee = "Employee";
}

public enum EmployeeStatus { Active, Probation, OnLeave, Inactive }
public enum EmploymentType { FullTime, PartTime, Contract, Intern }
public enum AttendanceStatus { Present, Late, HalfDay, WorkFromHome, Absent, OnLeave }
public enum LeaveType { Annual, Sick, Casual, Unpaid }
public enum LeaveStatus { Pending, Approved, Rejected, Cancelled }

/// <summary>Login account. HR users log in with a username, employees with their employee code.</summary>
public class AppUser
{
    public int Id { get; set; }
    public required string LoginId { get; set; }
    public required string PasswordHash { get; set; }
    public required string Role { get; set; }
    public required string DisplayName { get; set; }
    public int? EmployeeId { get; set; }
    public Employee? Employee { get; set; }
    public int FailedLoginAttempts { get; set; }
    public DateTime? LockoutEndUtc { get; set; }
    public DateTime? LastLoginUtc { get; set; }
}

public class Employee
{
    public int Id { get; set; }
    public required string EmployeeCode { get; set; }
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public required string Phone { get; set; }
    public required string Department { get; set; }
    public required string Position { get; set; }
    public string? ManagerName { get; set; }
    public required string Location { get; set; }
    public DateOnly DateOfBirth { get; set; }
    public DateOnly JoinDate { get; set; }
    public decimal Salary { get; set; }
    public EmploymentType EmploymentType { get; set; }
    public EmployeeStatus Status { get; set; }
    public int AnnualLeaveQuota { get; set; } = 18;
    public int SickLeaveQuota { get; set; } = 10;
    public int CasualLeaveQuota { get; set; } = 8;

    public string FullName => $"{FirstName} {LastName}";
    public List<AttendanceRecord> Attendance { get; set; } = [];
    public List<LeaveRequest> Leaves { get; set; } = [];
}

public class AttendanceRecord
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public Employee Employee { get; set; } = null!;
    public DateOnly Date { get; set; }
    public TimeOnly? CheckIn { get; set; }
    public TimeOnly? CheckOut { get; set; }
    public double WorkHours { get; set; }
    public AttendanceStatus Status { get; set; }
}

public class LeaveRequest
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public Employee Employee { get; set; } = null!;
    public LeaveType Type { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public int Days { get; set; }
    public required string Reason { get; set; }
    public LeaveStatus Status { get; set; }
    public DateTime AppliedOnUtc { get; set; }
    public string? ReviewedBy { get; set; }
    public string? ReviewComment { get; set; }
    public DateTime? ReviewedOnUtc { get; set; }
}
