# ERTMS Polaris · Train Simulator Classic

**ES** · Convierte un segundo monitor en la pantalla de conducción ERTMS de tu tren. Polaris lee la telemetría de Train Simulator Classic y reúne el velocímetro, la información de vía y los mensajes de cabina en una aplicación externa para Windows.

**EN** · Turn a second monitor into an ERTMS driver display. Polaris reads live telemetry from Train Simulator Classic and brings the speedometer, track information and cab messages together in a standalone Windows app.

[Español](#español) · [English](#english) · [Instalación / Setup](#run) · [MIT](LICENSE)

![ERTMS Polaris — Renfe 453 / Stadler FLIRT 3](docs/ertms-polaris.webp)

*Renfe 453 · Modo SR · Esperando datos de vía / SR mode · Waiting for track data*

## Español

### Una segunda pantalla para conducir en TSC

Mantén la vista de la cabina en el monitor principal y abre Polaris a pantalla completa en el segundo. La aplicación funciona fuera del juego y no necesita modificar el modelo 3D de la cabina.

1. **Prepara el servicio.** Introduce el número de maquinista y de tren, selecciona la composición y revisa sus datos.
2. **Durante la marcha**, consulta la velocidad actual, la velocidad objetivo y la distancia hasta la próxima restricción.
3. **Anticipa las paradas.** Selecciona las estaciones del escenario y sigue la distancia estimada a la próxima parada.

La captura muestra la interfaz real con una composición Renfe 453 seleccionada. A la izquierda está el velocímetro, en el centro se presenta la información de vía y en la parte inferior se registran los mensajes del servicio.

La información disponible depende del tren y la ruta. La distancia a las estaciones se estima mediante coordenadas y puede diferir del recorrido por vía. Uso exclusivo en simulación.

## English

### A second screen for driving in TSC

Keep the cab view on your main monitor and run Polaris full screen on the second. The app runs outside the game and requires no changes to the 3D cab model.

1. **Set up your service.** Enter the driver ID and train number, select a formation and review its details.
2. **While driving**, check your current speed, target speed and distance to the next restriction.
3. **Plan station stops.** Select stops from the scenario and follow the estimated distance to the next station.

The screenshot shows the actual interface with a Renfe 453 formation selected. The speedometer sits on the left, track information appears in the center and service messages are logged along the bottom.

Available data varies by train and route. Station distances are geographic estimates and may differ from actual track distance. For simulation only.

<a id="run"></a>
## Quick start / Inicio rápido

**Windows · Node.js 24 · Python 3.11 x64 · Train Simulator Classic**

Install Python with the Windows launcher. Run in PowerShell from the repository root.<br>
Instala Python con el lanzador de Windows. Ejecuta estos comandos en PowerShell desde la raíz del repositorio.

```powershell
py -3.11 --version
npm ci
npm run lint
npm run build
npm run app
```

Start a scenario and take control of a train. If the display keeps waiting, check the [local telemetry endpoint](http://127.0.0.1:8085/data/all).<br>
Abre un escenario y toma el control del tren. Si la pantalla sigue esperando, comprueba la [telemetría local](http://127.0.0.1:8085/data/all).

---

[MIT](LICENSE) © PolarisESP · Third-party logos, symbols and sounds retain their respective rights. Los logotipos, símbolos y sonidos de terceros conservan sus respectivos derechos.
