using HrApp.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace HrApp.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<AttendanceRecord> Attendance => Set<AttendanceRecord>();
    public DbSet<LeaveRequest> LeaveRequests => Set<LeaveRequest>();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        // Store enums as readable strings.
        builder.Properties<EmployeeStatus>().HaveConversion<string>();
        builder.Properties<EmploymentType>().HaveConversion<string>();
        builder.Properties<AttendanceStatus>().HaveConversion<string>();
        builder.Properties<LeaveType>().HaveConversion<string>();
        builder.Properties<LeaveStatus>().HaveConversion<string>();
        // SQLite cannot ORDER BY decimal, so persist money as double.
        builder.Properties<decimal>().HaveConversion<double>();
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<AppUser>(e =>
        {
            e.HasIndex(u => u.LoginId).IsUnique();
            e.Property(u => u.LoginId).HasMaxLength(50);
            e.HasOne(u => u.Employee).WithOne().HasForeignKey<AppUser>(u => u.EmployeeId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Employee>(e =>
        {
            e.HasIndex(x => x.EmployeeCode).IsUnique();
            e.HasIndex(x => x.Email).IsUnique();
            e.Ignore(x => x.FullName);
            e.Property(x => x.EmployeeCode).HasMaxLength(10);
            e.Property(x => x.FirstName).HasMaxLength(50);
            e.Property(x => x.LastName).HasMaxLength(50);
            e.Property(x => x.Email).HasMaxLength(120);
        });

        b.Entity<AttendanceRecord>(e =>
        {
            e.HasIndex(x => new { x.EmployeeId, x.Date }).IsUnique();
            e.HasOne(x => x.Employee).WithMany(x => x.Attendance).HasForeignKey(x => x.EmployeeId);
        });

        b.Entity<LeaveRequest>(e =>
        {
            e.HasIndex(x => x.Status);
            e.HasOne(x => x.Employee).WithMany(x => x.Leaves).HasForeignKey(x => x.EmployeeId);
            e.Property(x => x.Reason).HasMaxLength(500);
        });
    }
}
