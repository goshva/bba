$p = Start-Process -FilePath 'bun' -ArgumentList 'src/server.ts' -WorkingDirectory 'C:\soft\bun\bba' -RedirectStandardOutput 'C:\soft\bun\bba\s.out.log' -RedirectStandardError 'C:\soft\bun\bba\s.err.log' -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 4
Get-Content 'C:\soft\bun\bba\s.out.log' -ErrorAction SilentlyContinue | Select-Object -Last 1
