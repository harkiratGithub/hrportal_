# ---------- Build stage ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first so this layer is cached when only source files change.
COPY HrApp.Api.csproj ./
RUN dotnet restore HrApp.Api.csproj

COPY . .
RUN dotnet publish HrApp.Api.csproj -c Release -o /app --no-restore

# ---------- Runtime stage ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .

# The SQLite file lives in /app/data; the non-root 'app' user must be able to write it.
RUN mkdir -p /app/data && chown -R app:app /app/data
USER app

ENV ASPNETCORE_ENVIRONMENT=Production \
    ConnectionStrings__Default="Data Source=/app/data/hr.db"

EXPOSE 8080

# Hosts like Render/Railway pass the port in $PORT; fall back to 8080 locally.
ENTRYPOINT ["sh", "-c", "ASPNETCORE_HTTP_PORTS=${PORT:-8080} exec dotnet HrApp.Api.dll"]
