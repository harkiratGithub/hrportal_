using HrApp.Api.Models;
using HrApp.Api.Services;

namespace HrApp.Api.Data;

/// <summary>Generates deterministic dummy HR data (same seed => same data) relative to today's date.</summary>
public static class DataSeeder
{
    public const string DefaultEmployeePassword = "Emp@1234";

    private static readonly string[] FirstNames =
    [
        "Aarav", "Olivia", "Liam", "Emma", "Noah", "Ava", "Ethan", "Sophia", "Mason", "Isabella",
        "Lucas", "Mia", "Arjun", "Priya", "James", "Charlotte", "Benjamin", "Amelia", "Rohan", "Harper",
        "Daniel", "Evelyn", "Kabir", "Ananya", "Henry", "Abigail", "Jack", "Emily", "Samuel", "Ella",
        "David", "Grace", "Vikram", "Sara", "Owen", "Chloe", "Ryan", "Zoe", "Aditya", "Nora"
    ];

    private static readonly string[] LastNames =
    [
        "Sharma", "Smith", "Johnson", "Patel", "Williams", "Brown", "Singh", "Jones", "Garcia", "Miller",
        "Davis", "Gill", "Wilson", "Anderson", "Taylor", "Thomas", "Moore", "Kaur", "Martin", "Lee",
        "Clark", "Lewis", "Walker", "Mehta", "Hall", "Young", "King", "Wright", "Scott", "Green"
    ];

    public static readonly Dictionary<string, string[]> Departments = new()
    {
        ["Engineering"] = ["Software Engineer", "Senior Software Engineer", "Tech Lead", "QA Engineer", "DevOps Engineer"],
        ["Human Resources"] = ["HR Executive", "Talent Acquisition Specialist", "HR Business Partner"],
        ["Finance"] = ["Accountant", "Financial Analyst", "Payroll Specialist"],
        ["Sales"] = ["Sales Executive", "Account Manager", "Regional Sales Manager"],
        ["Marketing"] = ["Marketing Specialist", "Content Strategist", "SEO Analyst"],
        ["Operations"] = ["Operations Analyst", "Project Coordinator", "Operations Manager"],
        ["Customer Support"] = ["Support Associate", "Support Team Lead", "Customer Success Manager"],
    };

    public static readonly string[] Locations = ["New York", "London", "Bengaluru", "Toronto", "Remote"];

    private static readonly string[] LeaveReasons =
    [
        "Family function", "Medical appointment", "Personal work", "Vacation with family", "Fever and cold",
        "Attending a wedding", "Home relocation", "Child's school event", "Travel to hometown", "Rest and recovery"
    ];

    private static readonly string[] Managers =
    [
        "Rachel Adams", "Michael Chen", "Sunita Rao", "George Miller", "Laura Bennett", "Imran Qureshi", "Hannah Fox"
    ];

    public static void Seed(AppDbContext db)
    {
        if (db.Users.Any()) return;

        var rnd = new Random(2024);
        var today = DateOnly.FromDateTime(DateTime.Today);
        var deptNames = Departments.Keys.ToArray();

        // ---- HR accounts -------------------------------------------------
        db.Users.AddRange(
            new AppUser { LoginId = "admin", DisplayName = "HR Administrator", Role = Roles.Hr,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Admin@123") },
            new AppUser { LoginId = "hr.manager", DisplayName = "Sunita Rao", Role = Roles.Hr,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Hr@12345") });

        // ---- Employees ---------------------------------------------------
        var employeeHash = BCrypt.Net.BCrypt.HashPassword(DefaultEmployeePassword);
        var employees = new List<Employee>();
        for (var i = 0; i < 60; i++)
        {
            var first = FirstNames[i % FirstNames.Length];
            var last = LastNames[(i * 7 + 3) % LastNames.Length];
            var dept = deptNames[i % deptNames.Length];
            var positions = Departments[dept];
            var probation = i % 13 == 5;
            var inactive = i % 19 == 7;
            var join = probation
                ? today.AddDays(-rnd.Next(20, 80))
                : new DateOnly(2016, 1, 1).AddDays(rnd.Next(0, (today.AddDays(-120).DayNumber - new DateOnly(2016, 1, 1).DayNumber)));

            var emp = new Employee
            {
                EmployeeCode = $"EMP{1001 + i}",
                FirstName = first,
                LastName = last,
                Email = $"{first.ToLowerInvariant()}.{last.ToLowerInvariant()}{i + 1}@acmehr.example",
                Phone = $"+1 555 {rnd.Next(100, 999)} {rnd.Next(1000, 9999)}",
                Department = dept,
                Position = positions[rnd.Next(positions.Length)],
                ManagerName = Managers[i % Managers.Length],
                Location = Locations[rnd.Next(Locations.Length)],
                DateOfBirth = new DateOnly(rnd.Next(1975, 2002), rnd.Next(1, 13), rnd.Next(1, 28)),
                JoinDate = join,
                Salary = Math.Round((decimal)(rnd.Next(42, 165) * 1000), 0),
                EmploymentType = i % 11 == 4 ? EmploymentType.Contract
                    : i % 17 == 9 ? EmploymentType.PartTime
                    : probation && i % 2 == 0 ? EmploymentType.Intern
                    : EmploymentType.FullTime,
                Status = inactive ? EmployeeStatus.Inactive : probation ? EmployeeStatus.Probation : EmployeeStatus.Active,
            };
            employees.Add(emp);
            db.Users.Add(new AppUser
            {
                LoginId = emp.EmployeeCode, DisplayName = emp.FullName, Role = Roles.Employee,
                PasswordHash = employeeHash, Employee = emp
            });
        }
        db.Employees.AddRange(employees);

        // ---- Leave requests ---------------------------------------------
        var allLeaves = new List<LeaveRequest>();
        foreach (var emp in employees.Where(e => e.Status != EmployeeStatus.Inactive))
        {
            // Past leaves (last ~120 days)
            var cursor = Max(today.AddDays(-120), emp.JoinDate.AddDays(5));
            var pastCount = rnd.Next(1, 5);
            for (var k = 0; k < pastCount; k++)
            {
                var start = NextWeekday(cursor.AddDays(rnd.Next(5, 25)));
                var end = NextWeekday(start.AddDays(rnd.Next(0, 3)));
                if (end >= today) break;
                var status = rnd.Next(10) < 8 ? LeaveStatus.Approved : LeaveStatus.Rejected;
                allLeaves.Add(MakeLeave(emp, start, end, status, rnd, today));
                cursor = end;
            }

            // Upcoming leaves (next ~60 days), one may be in progress today
            var upCursor = today.AddDays(rnd.Next(-2, 3));
            var upCount = rnd.Next(0, 3);
            for (var k = 0; k < upCount; k++)
            {
                var start = NextWeekday(upCursor.AddDays(k == 0 ? 0 : rnd.Next(7, 25)));
                var end = NextWeekday(start.AddDays(rnd.Next(0, 4)));
                if (start <= cursor) continue;
                var status = rnd.Next(10) < 5 ? LeaveStatus.Pending : LeaveStatus.Approved;
                allLeaves.Add(MakeLeave(emp, start, end, status, rnd, today));
                upCursor = end;
                cursor = end;
            }
        }
        db.LeaveRequests.AddRange(allLeaves);

        // Employees on an approved leave covering today are "On Leave".
        foreach (var emp in employees.Where(e => e.Status == EmployeeStatus.Active))
        {
            if (allLeaves.Any(l => l.Employee == emp && l.Status == LeaveStatus.Approved
                                   && l.StartDate <= today && l.EndDate >= today))
                emp.Status = EmployeeStatus.OnLeave;
        }

        // ---- Attendance (last 90 days, weekdays only) -------------------
        foreach (var emp in employees.Where(e => e.Status != EmployeeStatus.Inactive))
        {
            var approved = allLeaves.Where(l => l.Employee == emp && l.Status == LeaveStatus.Approved).ToList();
            for (var d = Max(today.AddDays(-90), emp.JoinDate); d <= today; d = d.AddDays(1))
            {
                if (d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
                var rec = new AttendanceRecord { Employee = emp, Date = d };
                if (approved.Any(l => l.StartDate <= d && l.EndDate >= d))
                {
                    rec.Status = AttendanceStatus.OnLeave;
                }
                else
                {
                    var roll = rnd.Next(100);
                    rec.Status = roll switch
                    {
                        < 72 => AttendanceStatus.Present,
                        < 82 => AttendanceStatus.Late,
                        < 90 => AttendanceStatus.WorkFromHome,
                        < 95 => AttendanceStatus.HalfDay,
                        _ => AttendanceStatus.Absent,
                    };
                    if (rec.Status != AttendanceStatus.Absent)
                    {
                        var inMinutes = rec.Status == AttendanceStatus.Late ? rnd.Next(9 * 60 + 31, 11 * 60) : rnd.Next(8 * 60 + 15, 9 * 60 + 30);
                        var hours = rec.Status == AttendanceStatus.HalfDay ? rnd.Next(35, 50) / 10.0 : rnd.Next(78, 98) / 10.0;
                        rec.CheckIn = new TimeOnly(inMinutes / 60, inMinutes % 60);
                        if (d < today)
                        {
                            rec.CheckOut = rec.CheckIn.Value.AddMinutes(hours * 60);
                            rec.WorkHours = hours;
                        }
                    }
                }
                db.Attendance.Add(rec);
            }
        }

        db.SaveChanges();
    }

    private static LeaveRequest MakeLeave(Employee emp, DateOnly start, DateOnly end, LeaveStatus status, Random rnd, DateOnly today)
    {
        var type = (LeaveType)(rnd.Next(10) switch { < 5 => 0, < 7 => 1, < 9 => 2, _ => 3 });
        var applied = start.AddDays(-rnd.Next(3, 20));
        if (applied > today) applied = today;
        return new LeaveRequest
        {
            Employee = emp,
            Type = type,
            StartDate = start,
            EndDate = end,
            Days = LeaveCalculator.BusinessDays(start, end),
            Reason = LeaveReasons[rnd.Next(LeaveReasons.Length)],
            Status = status,
            AppliedOnUtc = applied.ToDateTime(new TimeOnly(10, 0), DateTimeKind.Utc),
            ReviewedBy = status == LeaveStatus.Pending ? null : "Sunita Rao",
            ReviewComment = status == LeaveStatus.Rejected ? "Insufficient team coverage for these dates." : status == LeaveStatus.Approved ? "Approved." : null,
            ReviewedOnUtc = status == LeaveStatus.Pending ? null : applied.AddDays(1).ToDateTime(new TimeOnly(15, 0), DateTimeKind.Utc),
        };
    }

    private static DateOnly NextWeekday(DateOnly d) =>
        d.DayOfWeek switch { DayOfWeek.Saturday => d.AddDays(2), DayOfWeek.Sunday => d.AddDays(1), _ => d };

    private static DateOnly Max(DateOnly a, DateOnly b) => a > b ? a : b;
}
