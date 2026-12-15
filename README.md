# ERTMS
Open-source ERTMS/ETCS Driver Machine Interface (DMI) and real-time telemetry bridge for Train Simulator Classic. Displays dynamic speed supervision, target distance, and ETCS operating modes on an external screen.

## Run on Windows

This snapshot uses the 1.1.18 external application. It excludes cab modifications and train installers. Live telemetry requires Train Simulator Classic. Available data varies by train and route.

Install Node.js 24 and Python 3.11 (64-bit) with the Windows Python launcher. Run these commands in PowerShell from the repository root.

```powershell
py -3.11 --version
npm ci
npm run lint
npm run build
npm run app
```

Electron launches the Python bridge automatically. Start a scenario and take control of a train. The local telemetry endpoint is http://127.0.0.1:8085/data/all.

For simulation only. Third-party logos, symbols and audio remain subject to their respective rights.
