![ERTMS Polaris — Train Simulator Classic · 260 km/h → 80 km/h](docs/polaris.svg)

**English** · An external ETCS driver display for Train Simulator Classic. Follow live speed, upcoming restrictions and braking curves on a second screen.

**Español** · Pantalla externa de conducción ETCS para Train Simulator Classic. Consulta en tiempo real la velocidad, las próximas restricciones y las curvas de frenado en un segundo monitor.

[English](#english) · [Español](#español) · [Quick start / Inicio rápido](#run) · [MIT](LICENSE)

## English

**How fast can you approach an 80 km/h restriction?** The chart above comes from the same [speed calculation](src/utils/etcs.ts) that powers the display. On level track with a brake percentage of 150%, the model gives 191.1 km/h at 2 km and 117.1 km/h at 500 m. These are simulated permitted speeds, not recorded train speeds.

Try the [example](examples/approach.mjs) with **Node.js 24** from the repository root. No simulator or package installation is required. Change 80 to another target speed in km/h.

```sh
node examples/approach.mjs 80
```

### From the simulator to the display

- The [Python bridge](server/connecterandsender.py) reads RailDriver telemetry. [Train profiles](src/hooks/useActiveTrainData.ts) account for differences between rolling stock.
- [Electron](electron/main.cjs) starts the bridge and hosts the interface. React receives updates through [server-sent events](src/utils/telemetryStream.ts).
- The [supervision model](src/utils/etcs.ts) combines distance, gradient and braking performance. The [service planner](src/hooks/useServiceStop.ts) tracks the next scheduled stop.

**Scope** · Version 1.1.18 runs outside the cab. Data coverage varies by train and route. Station approach distances are geographic estimates and may differ from track distance, particularly on curves. For simulation only.

## Español

**¿A qué velocidad puedes aproximarte a una limitación de 80 km/h?** La gráfica de portada usa el mismo [cálculo de velocidad](src/utils/etcs.ts) que la pantalla. En vía horizontal, con un porcentaje de frenado del 150 %, el modelo permite 191,1 km/h a 2 km y 117,1 km/h a 500 m. La curva representa el límite calculado en cada punto, no la velocidad registrada del tren.

Prueba el [ejemplo](examples/approach.mjs) con **Node.js 24** desde la raíz del repositorio. Funciona sin instalar el simulador ni descargar dependencias. Cambia 80 por otra velocidad objetivo en km/h.

```sh
node examples/approach.mjs 80
```

### Del simulador a la pantalla

- El [puente de Python](server/connecterandsender.py) lee la telemetría de RailDriver. Los [perfiles de tren](src/hooks/useActiveTrainData.ts) adaptan la lectura a cada modelo.
- [Electron](electron/main.cjs) inicia el puente y aloja la interfaz. React recibe las actualizaciones mediante [eventos enviados por el servidor](src/utils/telemetryStream.ts).
- El [modelo de supervisión](src/utils/etcs.ts) combina distancia, pendiente y capacidad de frenado. El [planificador de servicio](src/hooks/useServiceStop.ts) sigue la próxima parada prevista.

**Alcance** · La versión 1.1.18 funciona fuera de la cabina. Los datos disponibles dependen del tren y la ruta. La distancia a la estación se estima a partir de coordenadas y puede diferir del recorrido por vía, sobre todo en curvas. Uso exclusivo en simulación.

<a id="run"></a>
## Quick start / Inicio rápido

**Windows · Node.js 24 · Python 3.11 x64 · Train Simulator Classic**

Install Python with the Windows launcher. Run in PowerShell from the repository root.  
Instala Python con el lanzador de Windows. Ejecuta estos comandos en PowerShell desde la raíz del repositorio.

```powershell
py -3.11 --version
npm ci
npm run lint
npm run build
npm run app
```

Start a scenario and take control of a train. If the display keeps waiting, check the [local telemetry endpoint](http://127.0.0.1:8085/data/all).  
Abre un escenario y toma el control del tren. Si la pantalla sigue esperando, comprueba la [telemetría local](http://127.0.0.1:8085/data/all).

---

[MIT](LICENSE) © PolarisESP · Third-party logos, symbols and sounds retain their respective rights. Los logotipos, símbolos y sonidos de terceros conservan sus respectivos derechos.
