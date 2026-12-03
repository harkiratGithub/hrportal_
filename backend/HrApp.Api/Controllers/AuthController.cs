using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using HrApp.Api.Data;
using HrApp.Api.Dtos;
using HrApp.Api.Models;
using HrApp.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace HrApp.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(AppDbContext db, ITokenService tokens, ITokenRevocationStore revocations) : ControllerBase
{
    private const int MaxFailedAttempts = 5;
    private static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("login")]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest req, CancellationToken ct)
    {
        var loginId = req.LoginType == Roles.Employee ? req.LoginId.Trim().ToUpperInvariant() : req.LoginId.Trim().ToLowerInvariant();
        var user = await db.Users.Include(u => u.Employee).FirstOrDefaultAsync(u => u.LoginId == loginId, ct);

        // Same message for unknown user, wrong role and wrong password: no account enumeration.
        const string invalid = "Invalid credentials. Please check your ID and password.";
        if (user is null || user.Role != req.LoginType)
            return Problem(invalid, statusCode: StatusCodes.Status401Unauthorized);

        if (user.LockoutEndUtc is { } until && until > DateTime.UtcNow)
        {
            var mins = Math.Ceiling((until - DateTime.UtcNow).TotalMinutes);
            return Problem($"Account locked after too many failed attempts. Try again in {mins} minute(s).",
                statusCode: StatusCodes.Status423Locked);
        }

        if (!BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
        {
            user.FailedLoginAttempts++;
            var left = MaxFailedAttempts - user.FailedLoginAttempts;
            if (left <= 0)
            {
                user.LockoutEndUtc = DateTime.UtcNow.Add(LockoutDuration);
                user.FailedLoginAttempts = 0;
            }
            await db.SaveChangesAsync(ct);
            return Problem(left > 0 ? $"{invalid} {left} attempt(s) left before the account is locked."
                                    : $"Account locked for {LockoutDuration.TotalMinutes} minutes after too many failed attempts.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        if (user.Employee is { Status: EmployeeStatus.Inactive })
            return Problem("This account has been deactivated. Please contact HR.", statusCode: StatusCodes.Status403Forbidden);

        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        user.LastLoginUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        var (token, expires) = tokens.CreateToken(user);
        return new LoginResponse(token, expires, ToInfo(user));
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserInfo>> Me(CancellationToken ct)
    {
        var user = await db.Users.FindAsync([User.UserId()], ct);
        return user is null ? Unauthorized() : ToInfo(user);
    }

    [HttpPost("logout")]
    [Authorize]
    public IActionResult Logout()
    {
        var jti = User.FindFirstValue(JwtRegisteredClaimNames.Jti);
        var exp = User.FindFirstValue(JwtRegisteredClaimNames.Exp);
        if (jti is not null)
        {
            var expires = long.TryParse(exp, out var unix) ? DateTimeOffset.FromUnixTimeSeconds(unix).UtcDateTime : DateTime.UtcNow.AddHours(1);
            revocations.Revoke(jti, expires);
        }
        return NoContent();
    }

    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest req, CancellationToken ct)
    {
        var user = await db.Users.FindAsync([User.UserId()], ct);
        if (user is null) return Unauthorized();
        if (!BCrypt.Net.BCrypt.Verify(req.CurrentPassword, user.PasswordHash))
        {
            ModelState.AddModelError(nameof(req.CurrentPassword), "Current password is incorrect.");
            return ValidationProblem(ModelState);
        }
        if (req.CurrentPassword == req.NewPassword)
        {
            ModelState.AddModelError(nameof(req.NewPassword), "New password must be different from the current one.");
            return ValidationProblem(ModelState);
        }
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static UserInfo ToInfo(AppUser u) => new(u.Id, u.LoginId, u.DisplayName, u.Role, u.EmployeeId);
}
