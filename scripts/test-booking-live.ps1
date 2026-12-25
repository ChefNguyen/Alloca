param([switch]$Benchmark, [switch]$Browser)

$ErrorActionPreference = 'Stop'
$smokeRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$smokeTarget = Join-Path $smokeRoot 'backend/target'
$smokeJar = Join-Path $smokeTarget 'alloca-backend.jar'
if (-not (Test-Path -LiteralPath $smokeJar)) { throw 'Run backend mvnw verify first.' }
# Oracle's javapath shim can spawn a second JVM. Track the actual server process.
$smokeJavaHome = $env:JAVA_HOME
if (-not $smokeJavaHome) {
    $javaSettings = & java -XshowSettings:properties -version 2>&1 | Out-String
    if ($javaSettings -match '(?m)^\s*java\.home\s*=\s*(.+)$') { $smokeJavaHome = $Matches[1].Trim() }
}
if (-not $smokeJavaHome) { throw 'Cannot locate Java. Set JAVA_HOME to the JDK directory.' }
$smokeWindows = $env:OS -eq 'Windows_NT'
$smokeJavaBinary = if ($smokeWindows) { 'bin/java.exe' } else { 'bin/java' }
$smokeJava = Join-Path $smokeJavaHome $smokeJavaBinary
$smokeListeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
$smokePorts = @(15436, 18083)
if ($Browser) { $smokePorts += 15173 }
foreach ($smokePort in $smokePorts) {
    if ($smokeListeners.Port -contains $smokePort) {
        throw "Test port $smokePort is already in use. No existing service was changed."
    }
}
$smokeContainer = $null
$smokeProcess = $null
$smokeOldBase = $env:ALLOCA_SMOKE_BASE_URL
try {
    # No volumes and an ephemeral container: application/Supabase databases are never used.
    $smokeContainer = (& docker run --rm -d --label com.alloca.test=booking-live-smoke -p 127.0.0.1:15436:5432 -e POSTGRES_USER=smoke -e POSTGRES_DB=smoke -e POSTGRES_PASSWORD=only-smoke-password postgres:16-alpine).Trim()
    if ($LASTEXITCODE -ne 0 -or $smokeContainer -notmatch '^[0-9a-f]{64}$') { throw 'Could not start isolated PostgreSQL.' }
    $smokeDeadline = (Get-Date).AddSeconds(45)
    do {
        & docker exec $smokeContainer pg_isready -U smoke -d smoke 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $smokeDeadline)
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL startup timed out.' }

    $smokeLog = Join-Path $smokeTarget 'booking-live-server.log'
    $smokeErrors = Join-Path $smokeTarget 'booking-live-server-errors.log'
    $smokeArgs = @('-jar', ('"' + $smokeJar + '"'),
        '--spring.config.location=optional:classpath:booking-smoke-no-config.properties',
        '--app.floor-map.local-dir=backend/target/booking-smoke-maps',
        '--spring.datasource.url=jdbc:postgresql://127.0.0.1:15436/smoke', '--spring.datasource.username=smoke', '--spring.datasource.password=only-smoke-password',
        '--spring.jpa.hibernate.ddl-auto=validate', '--spring.jpa.open-in-view=false', '--spring.jpa.properties.hibernate.jdbc.time_zone=UTC',
        '--spring.jackson.deserialization.fail-on-unknown-properties=true',
        '--spring.jackson.deserialization.accept-float-as-int=false', '--spring.jackson.deserialization.fail-on-numbers-for-enums=true',
        '--JWT_SECRET=isolated-booking-live-smoke-secret-at-least-32-bytes',
        '--CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:15173', '--server.address=127.0.0.1', '--server.port=18083')
    $smokeLaunch = @{
        FilePath = $smokeJava
        ArgumentList = $smokeArgs
        WorkingDirectory = $smokeRoot
        PassThru = $true
        RedirectStandardOutput = $smokeLog
        RedirectStandardError = $smokeErrors
    }
    if ($smokeWindows) { $smokeLaunch.WindowStyle = 'Hidden' }
    $smokeProcess = Start-Process @smokeLaunch
    $smokeDeadline = (Get-Date).AddSeconds(60)
    do {
        if ($smokeProcess.HasExited) { throw "Test server exited. Check $smokeLog and $smokeErrors." }
        if ((Get-Content -LiteralPath $smokeLog -Raw -ErrorAction SilentlyContinue) -match 'Started AllocaApplication') { break }
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $smokeDeadline)
    if ((Get-Date) -ge $smokeDeadline) { throw 'Test server startup timed out.' }

    $smokeSql = @'
create extension if not exists pgcrypto;
insert into users(id,username,email,password_hash,full_name,role) values
('00000000-0000-0000-0000-000000000101','booking-smoke-owner','smoke@example.invalid',crypt('Only-Smoke-123!',gen_salt('bf',12)),'Smoke Owner','EMPLOYEE'),
('00000000-0000-0000-0000-000000000102','booking-smoke-admin','smoke-admin@example.invalid',crypt('Only-Smoke-123!',gen_salt('bf',12)),'Smoke Admin','ADMIN');
insert into zones(id,name,floor,building) values ('00000000-0000-0000-0000-000000000201','Smoke zone','1','Test');
insert into resources(id,name,type,capacity,status,zone_id) values ('00000000-0000-0000-0000-000000000301','Live smoke room','ROOM',4,'AVAILABLE','00000000-0000-0000-0000-000000000201');
insert into resource_schedules(id,resource_id,day_of_week,start_time,end_time)
select gen_random_uuid(),'00000000-0000-0000-0000-000000000301',day,'08:00','17:00' from generate_series(1,7) day;
'@
    & docker exec $smokeContainer psql -v ON_ERROR_STOP=1 -U smoke -d smoke -c $smokeSql | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Failed to seed isolated fixture.' }
    $env:ALLOCA_SMOKE_BASE_URL = 'http://127.0.0.1:18083'
    Push-Location (Join-Path $smokeRoot 'frontend')
    try {
        & node tests/booking-live-smoke.ts
        if ($LASTEXITCODE -ne 0) { throw 'Frontend live API smoke test failed.' }
        if ($Benchmark) {
            & node tests/dashboard-benchmark.ts
            if ($LASTEXITCODE -ne 0) { throw 'Dashboard benchmark failed.' }
        }
        if ($Browser) {
            $history = @"
insert into bookings(id,resource_id,user_id,created_by,start_time,end_time,status)
select gen_random_uuid(),'00000000-0000-0000-0000-000000000301',id,id,
       now()-interval '25 hours',now()-interval '24 hours','COMPLETED'
from users where username='booking-smoke-admin';
"@
            & docker exec $smokeContainer psql -v ON_ERROR_STOP=1 -U smoke -d smoke -c $history | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'Could not seed booking history.' }
            & node tests/booking-browser.ts
            if ($LASTEXITCODE -ne 0) { throw 'Browser regression failed.' }
        }
    } finally { Pop-Location }
} finally {
    $env:ALLOCA_SMOKE_BASE_URL = $smokeOldBase
    if ($smokeProcess -and -not $smokeProcess.HasExited) {
        Stop-Process -InputObject $smokeProcess
        $null = $smokeProcess.WaitForExit(10000)
    }
    # Only the exact container ID created above is stopped; --rm removes its disposable data.
    if ($smokeContainer -and $smokeContainer -match '^[0-9a-f]{64}$') { & docker stop --time 5 $smokeContainer | Out-Null }
}
