using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using HrApp.Api.Models;
using Microsoft.IdentityModel.Tokens;

namespace HrApp.Api.Services;

public class JwtOptions
{
    public const string Section = "Jwt";
    public string Issuer { get; set; } = "HrApp.Api";
    public string Audience { get; set; } = "HrApp.Client";
    public string Key { get; set; } = string.Empty;
    public int ExpiryMinutes { get; set; } = 60;
}

public interface ITokenService
{
    (string Token, DateTime ExpiresAtUtc) CreateToken(AppUser user);
}

public class TokenService(Microsoft.Extensions.Options.IOptions<JwtOptions> options) : ITokenService
{
    private readonly JwtOptions _opt = options.Value;

    public (string Token, DateTime ExpiresAtUtc) CreateToken(AppUser user)
    {
        var expires = DateTime.UtcNow.AddMinutes(_opt.ExpiryMinutes);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new(AppClaims.LoginId, user.LoginId),
            new(AppClaims.Name, user.DisplayName),
            new(AppClaims.Role, user.Role),
        };
        if (user.EmployeeId is { } empId) claims.Add(new Claim(AppClaims.EmployeeId, empId.ToString()));

        var creds = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_opt.Key)), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(_opt.Issuer, _opt.Audience, claims,
            notBefore: DateTime.UtcNow, expires: expires, signingCredentials: creds);
        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}

/// <summary>
/// JWTs are stateless, so logout records the token id (jti) here until the token would have expired anyway.
/// In-memory is enough for a single-instance demo; use Redis or a DB table when scaling out.
/// </summary>
public interface ITokenRevocationStore
{
    void Revoke(string jti, DateTime expiresAtUtc);
    bool IsRevoked(string jti);
}

public class InMemoryTokenRevocationStore : ITokenRevocationStore
{
    private readonly ConcurrentDictionary<string, DateTime> _revoked = new();

    public void Revoke(string jti, DateTime expiresAtUtc)
    {
        _revoked[jti] = expiresAtUtc;
        foreach (var (key, exp) in _revoked)
            if (exp < DateTime.UtcNow) _revoked.TryRemove(key, out _);
    }

    public bool IsRevoked(string jti) => _revoked.ContainsKey(jti);
}

public static class AppClaims
{
    // Raw (unmapped) JWT claim names; JwtBearer is configured with MapInboundClaims = false.
    public const string EmployeeId = "employee_id";
    public const string LoginId = "login_id";
    public const string Name = "name";
    public const string Role = "role";

    public static int UserId(this ClaimsPrincipal p) => int.Parse(p.FindFirstValue(JwtRegisteredClaimNames.Sub)!);

    public static int? EmployeeIdOf(this ClaimsPrincipal p) =>
        int.TryParse(p.FindFirstValue(EmployeeId), out var id) ? id : null;
}

public static class LeaveCalculator
{
    /// <summary>Counts Monday–Friday days in the inclusive range.</summary>
    public static int BusinessDays(DateOnly start, DateOnly end)
    {
        var days = 0;
        for (var d = start; d <= end; d = d.AddDays(1))
            if (d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) days++;
        return days;
    }

    public static int Quota(Employee e, LeaveType type) => type switch
    {
        LeaveType.Annual => e.AnnualLeaveQuota,
        LeaveType.Sick => e.SickLeaveQuota,
        LeaveType.Casual => e.CasualLeaveQuota,
        _ => int.MaxValue,
    };
}
