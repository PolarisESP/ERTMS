# ERTMS 0.10.0-beta · Train Simulator Classic

**ES** · Conduce en la pantalla principal y usa un segundo monitor, una tablet o el móvil como pantalla de conducción ETCS. ERTMS reúne la velocidad, los próximos cambios de límite y los avisos del tren en una aplicación externa para Windows.

**EN** · Keep the cab on your main screen and use a second monitor, tablet or phone as an ETCS driver display. ERTMS brings speed, upcoming restrictions and train alerts together in a standalone Windows app.

**[Descargar para Windows x64 / Download for Windows x64](https://github.com/PolarisESP/ERTMS/releases/download/v0.10.0-beta/ERTMS_Setup.exe)** · [Español](#español) · [English](#english) · [Desarrollo / Development](#development)

![Pantalla de ERTMS con la Renfe 453 seleccionada, velocímetro y mensajes de servicio](docs/ertms-polaris.webp)

*Renfe 453 · Modo SR / SR mode · Esperando datos de vía / Waiting for track data*

## Español

**Desde 1.x** · La numeración se reinicia. Instala esta beta manualmente una vez y usa el acceso directo ERTMS Beta. La antigua beta 1.2.1 puede permanecer instalada por separado.

### Tu primera circulación

1. **Instala ERTMS** con [ERTMS_Setup.exe](https://github.com/PolarisESP/ERTMS/releases/download/v0.10.0-beta/ERTMS_Setup.exe). El instalador incluye la interfaz y el puente de telemetría. No necesitas instalar Python ni Node.js, y no se modifican las cabinas.
2. **Abre un escenario** en Train Simulator Classic, toma el control del tren y abre ERTMS. Introduce el número de maquinista, el número de tren y los datos de la composición.
3. **Durante la marcha**, consulta la velocidad actual en el velocímetro. Si hay datos de vía, el panel de planificación muestra los próximos cambios de velocidad y la distancia al objetivo. Los avisos y cambios de modo aparecen en el registro inferior.
4. **Prepara las paradas** desde Herramientas. Puedes importar las del escenario, seleccionar las de tu servicio y guardar la selección por ruta y escenario. La distancia estimada al marcador de estación puede diferir de la distancia real por vía.

### El móvil o la tablet como pantalla de cabina

Conecta el dispositivo a la misma red local que el PC. En ERTMS, abre **Herramientas → Vincular Móvil** y escanea el código QR. La pantalla se abre en el navegador, sin instalar otra aplicación. Si usas varias tarjetas de red, selecciona la IP del PC que corresponde a tu red doméstica. También puedes abrir la dirección que aparece junto al QR.

El PC mantiene la conexión con el simulador. El acceso móvil usa HTTP en el puerto 3000. Úsalo en una red privada de confianza.

### Trenes y rutas

ERTMS reconoce **diez perfiles**. La identificación del tren no garantiza que todas las versiones del complemento proporcionen los mismos datos.

| Servicio | Material reconocido |
| --- | --- |
| Renfe AVE | S-100, S-102, S-103 en composición simple o doble y S-112 |
| Renfe Alvia | S-130 |
| Renfe Cercanías | 447, Civia 463/464/465 y 453 (Stadler FLIRT 3) |
| Alta velocidad internacional | DB BR 407 y TGV Duplex |

Por ejemplo, los perfiles del S-103 y el BR 407 buscan canales de velocidad objetivo LZB. En el S-100, S-102, S-112 y S-130, la disponibilidad de objetivos depende de la información de vía que reciba ERTMS. El velocímetro puede funcionar aunque el panel de planificación esté esperando datos.

| Ruta | Cobertura en la versión 0.10.0-beta |
| --- | --- |
| LAV Málaga–Córdoba | Selección de sentido y estación de partida. Perfil de velocidad y localización sobre el trazado cuando se confirma la ruta. |
| LAV Iberia | Disponible en el selector. La planificación depende de los datos de vía del escenario. |
| Otras rutas de TSC | La telemetría básica puede funcionar con un tren reconocido. No se garantiza la planificación completa. |

**Próximas rutas previstas** · Cataluña Exprés, C-1 de Valencia y Corredor Mediterráneo. El objetivo es comprobar la identificación del recorrido, las restricciones y las paradas en ambos sentidos. No hay fecha de lanzamiento confirmada.

### De dónde sale la información

- **Tren.** El [puente de Python](server/connecterandsender.py) consulta la API RailDriver de TSC mediante `RailDriver64.dll`. Identifica la locomotora con `GetLocoName`, enumera sus controles con `GetControllerList` y lee sus valores con `GetControllerValue`. Los perfiles permiten interpretar señales que cada fabricante nombra de forma distinta.
- **Vía.** El [lector de rutas](server/route_sync.py) analiza los archivos locales de RailWorks y los marcadores del escenario. El [cálculo de posición](src/hooks/useRouteDistance.ts) combina las coordenadas del simulador con la velocidad y el tiempo de simulación. Cerca de Málaga, por ejemplo, se comprueba la ruta antes de aplicar el perfil de la LAV para evitar confundirla con la línea de Bobadilla.
- **Pantalla.** El [modelo de supervisión](src/utils/etcs.ts) calcula la velocidad permitida a partir de la distancia, la velocidad objetivo, la pendiente y el porcentaje de frenado. Electron distribuye los datos a la interfaz React mediante [eventos en tiempo real](src/utils/telemetryStream.ts).

## English

**Coming from 1.x?** The version numbering has restarted. Install this beta manually once and use the ERTMS Beta shortcut. The older 1.2.1 beta can remain installed separately.

### Your first run

1. **Install ERTMS** using [ERTMS_Setup.exe](https://github.com/PolarisESP/ERTMS/releases/download/v0.10.0-beta/ERTMS_Setup.exe). It includes the display and telemetry bridge. No separate Python or Node.js installation is needed. The installer leaves cab models untouched.
2. **Start a scenario** in Train Simulator Classic, take control of the train and launch ERTMS. Enter your driver ID, train number and formation details.
3. **While driving**, read your current speed on the dial. When track data is available, the planning area shows upcoming speed changes and the distance to the target. The lower message log records alerts and mode changes.
4. **Plan your stops** in the Tools menu. Import scenario stops, select the ones served by your train and save the selection for that route and scenario. Estimated distance to a station marker may differ from actual track distance.

### Use a phone or tablet as your display

Connect your device to the same local network as your PC. Open **Herramientas → Vincular Móvil** in ERTMS and scan the QR code. The display opens in your browser without a separate app. If your PC has multiple network adapters, select the IP address for your home network. You can also enter the address shown next to the QR code.

The PC stays connected to the simulator. Mobile access uses HTTP on port 3000. Use a trusted private network.

### Trains and routes

ERTMS recognises **ten train profiles**. Available data varies between add-ons and versions, even when the train is identified correctly.

| Service | Recognised rolling stock |
| --- | --- |
| Renfe AVE | S-100, S-102, S-103 in single or double formation, S-112 |
| Renfe Alvia | S-130 |
| Renfe commuter services | 447, Civia 463/464/465 and 453 (Stadler FLIRT 3) |
| International high speed | DB BR 407 and TGV Duplex |

For example, the S-103 and BR 407 profiles look for LZB target speed channels. On the S-100, S-102, S-112 and S-130, targets depend on the track information ERTMS receives. The speedometer can work while the planning area is still waiting for data.

| Route | Coverage in version 0.10.0-beta |
| --- | --- |
| Málaga–Córdoba high-speed line | Direction and starting station selection. Speed profile and position along the line once the route is confirmed. |
| LAV Iberia | Available in the route selector. Planning depends on scenario track data. |
| Other TSC routes | Basic telemetry may work with a recognised train. Full planning coverage is not guaranteed. |

**Planned routes** · Cataluña Exprés, Valencia C-1 and the Mediterranean Corridor. The aim is to verify route identification, speed restrictions and stops in both directions. No release dates have been set.

### How the display gets its data

- **Train.** The [Python bridge](server/connecterandsender.py) connects to the TSC RailDriver API through `RailDriver64.dll`. It identifies the locomotive with `GetLocoName`, lists controls with `GetControllerList` and reads values with `GetControllerValue`. Train profiles map different manufacturers’ control names to common readings.
- **Track.** The [route reader](server/route_sync.py) analyses local RailWorks files and scenario markers. [Position tracking](src/hooks/useRouteDistance.ts) combines simulator coordinates, speed and simulation time. Near Málaga, for example, ERTMS checks the route before applying the high-speed profile to avoid confusing it with the Bobadilla line.
- **Display.** The [supervision model](src/utils/etcs.ts) uses distance, target speed, gradient and brake percentage to calculate permitted speed. Electron delivers [live updates](src/utils/telemetryStream.ts) to the React interface.

## Development

**Desde el código fuente / From source** · Windows x64 · Node.js 24 · Python 3.11 · PowerShell

```powershell
py -3.11 --version
npm ci
npm run lint
npm run build
npm run app
```

Electron inicia el puente automáticamente. Si no llegan datos, comprueba la [telemetría local](http://127.0.0.1:8085/data/all) con un escenario activo.

Electron starts the bridge automatically. If data is missing, check the [local telemetry endpoint](http://127.0.0.1:8085/data/all) with a scenario running.

---

**Solo para simulación / For simulation only** · [MIT](LICENSE) © PolarisESP. Las marcas, imágenes y sonidos de terceros conservan sus propios derechos. Third-party trademarks, images and sounds remain subject to their respective rights.
