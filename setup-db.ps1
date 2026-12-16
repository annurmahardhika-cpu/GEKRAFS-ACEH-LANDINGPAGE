$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "=== GEKRAFS Aceh - Setup Tabel Database ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Buka Neon Console -> project yang dipakai Vercel -> branch aktif -> Connect."
Write-Host "Copy connection string yang mengandung '-pooler' dan 'sslmode=require'."
Write-Host ""

$secure = Read-Host -AsSecureString "Paste DATABASE_URL (input tidak terlihat)"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $url = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

if ([string]::IsNullOrWhiteSpace($url)) {
  Write-Host "DATABASE_URL kosong." -ForegroundColor Red
  exit 1
}

try {
  $hostName = ([Uri]$url).Host
  if ([string]::IsNullOrWhiteSpace($hostName)) { throw "host kosong" }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $bytes = [Text.Encoding]::UTF8.GetBytes($hostName)
  $hash = -join ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString("x2") })
  $shortHash = $hash.Substring(0, 12)
  $expectedHash = "346d393532c5"
  $expectedDatabase = "neondb"
  $databaseName = ([Uri]$url).AbsolutePath.TrimStart("/")
  $roleName = ([Uri]$url).UserInfo.Split(":")[0]
  Write-Host "Host hash: $shortHash" -ForegroundColor Yellow
  Write-Host "Database: $databaseName" -ForegroundColor Yellow
  Write-Host "Role: $roleName" -ForegroundColor Yellow
  if ($databaseName -ne $expectedDatabase) {
    Write-Host "Database TIDAK cocok. Vercel memakai database '$expectedDatabase', tapi string ini memakai '$databaseName'." -ForegroundColor Red
    Write-Host "Di jendela Connect Neon, ubah dropdown Database menjadi '$expectedDatabase', lalu copy ulang." -ForegroundColor Yellow
    Write-Host "Tidak ada perubahan yang dilakukan." -ForegroundColor Yellow
    exit 0
  }
  if ($url -notmatch "-pooler") {
    Write-Host "Peringatan: string ini bukan pooled connection. Sebaiknya pakai yang '-pooler'." -ForegroundColor Yellow
  }
  if ($shortHash -ne $expectedHash) {
    Write-Host "Hash ini TIDAK cocok dengan database yang dipakai Vercel ($expectedHash)." -ForegroundColor Red
    Write-Host "Project/branch ini bukan yang dipakai Vercel. Coba project lain." -ForegroundColor Yellow
    Write-Host "Tidak ada perubahan yang dilakukan." -ForegroundColor Yellow
    exit 0
  }
  Write-Host "Hash COCOK dengan database yang dipakai Vercel." -ForegroundColor Green
} catch {
  Write-Host "Format connection string tidak valid." -ForegroundColor Red
  exit 1
}

$env:DATABASE_URL = $url

Write-Host ""
Write-Host "Membuat tabel di database..." -ForegroundColor Cyan
npx --yes pnpm@10 --filter @workspace/db exec drizzle-kit push --force --schema ./src/schema/index.ts --dialect postgresql --url $env:DATABASE_URL

if ($LASTEXITCODE -ne 0) {
  Write-Host "Gagal. Periksa pesan error di atas." -ForegroundColor Red
  exit $LASTEXITCODE
}

Write-Host ""
Write-Host "Selesai." -ForegroundColor Green
Write-Host "Cek: https://gekrafs-api-aceh-three.vercel.app/api/healthz/db" -ForegroundColor Green
Write-Host "Harus muncul contentTable: true." -ForegroundColor Green
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
