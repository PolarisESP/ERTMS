/**
 * routeData.ts
 * LAV Málaga-Córdoba (Línea 030 ADIF / trazado RailWorks).
 *
 * Convención de PK continua:
 *   Enlace Córdoba Central → Bif. Málaga AV: -14.84 → 0.000 km (STM / LZB)
 *   Bifurcación Málaga AV:                    0.000 km
 *   Troncal LAV Bif. Málaga → Málaga M.Z.:    0.000 → 154.500 km (ETCS N1 hasta PK 153.5)
 *
 * Para eventos con longitud física (zona_neutra, tunel, viaducto):
 *   km        → km de entrada en sentido S Málaga  (ascendente, Córdoba → Málaga)
 *   kmCordoba → km de entrada en sentido S Córdoba (descendente, Málaga → Córdoba)
 *               = km de salida del evento en sentido S Málaga
 * Si kmCordoba no se especifica se usa km para ambos sentidos.
 */

export const MIN_ROUTE_KM = -14.85;
export const MAX_ROUTE_KM = 154.5;

export type EventType = 'zona_neutra' | 'tunel' | 'viaducto' | 'velocidad' | 'estacion' | 'bifurcacion' | 'pkm';

export interface RouteEvent {
  km:          number;   // km entrada en sentido S Málaga (o único valor si no hay diferencia)
  kmCordoba?:  number;   // km entrada en sentido S Córdoba (= salida en sentido S Málaga)
  type:        EventType;
  label:       string;
  icon?:       string;
  icon2?:      string;
  speed?:      number;
}

export interface RouteWaypoint {
  km:  number;
  lat: number;
  lon: number;
}

export interface SpeedStep {
  km:    number;
  speed: number;
}

export const STATION_KM: Record<string, number> = {
  'Córdoba':      -14.440,
  'Bif. Málaga':    0.000,
  'La Marota':      7.405,
  'Santaella':     34.140,
  'Puente Genil':  61.100,
  'La Roda':       78.200,
  'Antequera':     96.570,
  'Abdalajís':    108.500,
  'Álora':        121.240,
  'Cártama':      134.100,
  'Campanillas':  143.020,
  'Los Prados':   149.120,
  'Málaga':       154.407,
};

// ── Waypoints GPS reales extraídos de RailWorks (Tracks.bin + Track Tiles UTM) ─
export const ROUTE_WAYPOINTS: RouteWaypoint[] = [
  { km: -14.841, lat: 37.889815, lon: -4.787127 },
  { km: -14.728, lat: 37.889176, lon: -4.788128 },
  { km: -14.692, lat: 37.888990, lon: -4.788468 },
  { km: -14.197, lat: 37.886746, lon: -4.793322 },
  { km: -14.138, lat: 37.886509, lon: -4.793928 },
  { km: -13.972, lat: 37.885952, lon: -4.795678 },
  { km: -13.884, lat: 37.885600, lon: -4.796579 },
  { km: -13.686, lat: 37.884708, lon: -4.798529 },
  { km: -13.626, lat: 37.884402, lon: -4.799088 },
  { km: -12.555, lat: 37.879561, lon: -4.809619 },
  { km: -12.545, lat: 37.879500, lon: -4.809704 },
  { km: -12.339, lat: 37.878630, lon: -4.811776 },
  { km: -12.249, lat: 37.878285, lon: -4.812701 },
  { km: -12.159, lat: 37.877966, lon: -4.813640 },
  { km: -11.397, lat: 37.875523, lon: -4.821737 },
  { km: -10.617, lat: 37.873029, lon: -4.830026 },
  { km: -9.837, lat: 37.870534, lon: -4.838315 },
  { km: -9.057, lat: 37.868039, lon: -4.846603 },
  { km: -8.287, lat: 37.865575, lon: -4.854784 },
  { km: -7.507, lat: 37.863079, lon: -4.863071 },
  { km: -6.727, lat: 37.860582, lon: -4.871357 },
  { km: -5.950, lat: 37.858096, lon: -4.879606 },
  { km: -5.627, lat: 37.857101, lon: -4.883063 },
  { km: -5.047, lat: 37.855421, lon: -4.889299 },
  { km: -4.851, lat: 37.854823, lon: -4.891401 },
  { km: -4.053, lat: 37.852221, lon: -4.899855 },
  { km: -3.250, lat: 37.849602, lon: -4.908353 },
  { km: -2.399, lat: 37.846998, lon: -4.917452 },
  { km: -1.549, lat: 37.844402, lon: -4.926536 },
  { km: -0.749, lat: 37.841859, lon: -4.935040 },
  { km: 0.047, lat: 37.839326, lon: -4.943505 },
  { km: 0.310, lat: 37.838451, lon: -4.946280 },
  { km: 0.588, lat: 37.837562, lon: -4.949225 },
  { km: 0.774, lat: 37.836916, lon: -4.951186 },
  { km: 0.989, lat: 37.836107, lon: -4.953394 },
  { km: 1.195, lat: 37.835253, lon: -4.955476 },
  { km: 1.389, lat: 37.834378, lon: -4.957387 },
  { km: 1.576, lat: 37.833458, lon: -4.959163 },
  { km: 1.754, lat: 37.832526, lon: -4.960813 },
  { km: 1.904, lat: 37.831705, lon: -4.962156 },
  { km: 2.495, lat: 37.828366, lon: -4.967396 },
  { km: 2.645, lat: 37.827496, lon: -4.968692 },
  { km: 2.794, lat: 37.826600, lon: -4.969960 },
  { km: 3.024, lat: 37.825175, lon: -4.971851 },
  { km: 3.244, lat: 37.823757, lon: -4.973596 },
  { km: 3.464, lat: 37.822287, lon: -4.975273 },
  { km: 3.684, lat: 37.820769, lon: -4.976879 },
  { km: 3.904, lat: 37.819205, lon: -4.978413 },
  { km: 4.144, lat: 37.817451, lon: -4.980008 },
  { km: 4.378, lat: 37.815698, lon: -4.981490 },
  { km: 4.614, lat: 37.813897, lon: -4.982905 },
  { km: 4.768, lat: 37.812697, lon: -4.983791 },
  { km: 5.775, lat: 37.804817, lon: -4.989460 },
  { km: 6.785, lat: 37.796914, lon: -4.995144 },
  { km: 7.795, lat: 37.789013, lon: -5.000825 },
  { km: 8.794, lat: 37.781191, lon: -5.006448 },
  { km: 8.991, lat: 37.779640, lon: -5.007534 },
  { km: 9.159, lat: 37.778301, lon: -5.008427 },
  { km: 9.319, lat: 37.777016, lon: -5.009245 },
  { km: 9.489, lat: 37.775637, lon: -5.010083 },
  { km: 9.649, lat: 37.774327, lon: -5.010840 },
  { km: 9.819, lat: 37.772924, lon: -5.011610 },
  { km: 9.979, lat: 37.771592, lon: -5.012304 },
  { km: 10.138, lat: 37.770256, lon: -5.012965 },
  { km: 10.307, lat: 37.768832, lon: -5.013631 },
  { km: 10.625, lat: 37.766122, lon: -5.014790 },
  { km: 10.944, lat: 37.763367, lon: -5.015829 },
  { km: 11.263, lat: 37.760581, lon: -5.016741 },
  { km: 11.583, lat: 37.757767, lon: -5.017524 },
  { km: 11.903, lat: 37.754933, lon: -5.018177 },
  { km: 12.222, lat: 37.752085, lon: -5.018699 },
  { km: 12.541, lat: 37.749229, lon: -5.019088 },
  { km: 12.861, lat: 37.746355, lon: -5.019346 },
  { km: 13.181, lat: 37.743475, lon: -5.019471 },
  { km: 13.501, lat: 37.740594, lon: -5.019463 },
  { km: 13.819, lat: 37.737724, lon: -5.019323 },
  { km: 14.138, lat: 37.734864, lon: -5.019052 },
  { km: 14.455, lat: 37.732023, lon: -5.018650 },
  { km: 14.774, lat: 37.729180, lon: -5.018116 },
  { km: 15.094, lat: 37.726347, lon: -5.017450 },
  { km: 15.414, lat: 37.723536, lon: -5.016654 },
  { km: 16.154, lat: 37.717081, lon: -5.014532 },
  { km: 16.904, lat: 37.710549, lon: -5.012369 },
  { km: 17.093, lat: 37.708904, lon: -5.011800 },
  { km: 17.293, lat: 37.707180, lon: -5.011148 },
  { km: 17.483, lat: 37.705553, lon: -5.010479 },
  { km: 17.673, lat: 37.703940, lon: -5.009763 },
  { km: 17.873, lat: 37.702256, lon: -5.008959 },
  { km: 18.113, lat: 37.700257, lon: -5.007927 },
  { km: 18.363, lat: 37.698201, lon: -5.006773 },
  { km: 18.612, lat: 37.696173, lon: -5.005542 },
  { km: 18.852, lat: 37.694256, lon: -5.004287 },
  { km: 19.092, lat: 37.692369, lon: -5.002962 },
  { km: 19.342, lat: 37.690437, lon: -5.001508 },
  { km: 19.592, lat: 37.688540, lon: -4.999982 },
  { km: 19.842, lat: 37.686682, lon: -4.998383 },
  { km: 20.942, lat: 37.678649, lon: -4.991076 },
  { km: 22.053, lat: 37.670541, lon: -4.983695 },
  { km: 22.253, lat: 37.669094, lon: -4.982345 },
  { km: 22.442, lat: 37.667737, lon: -4.981033 },
  { km: 22.792, lat: 37.665286, lon: -4.978540 },
  { km: 23.152, lat: 37.662831, lon: -4.975876 },
  { km: 23.512, lat: 37.660446, lon: -4.973114 },
  { km: 23.872, lat: 37.658133, lon: -4.970257 },
  { km: 24.232, lat: 37.655894, lon: -4.967306 },
  { km: 24.412, lat: 37.654804, lon: -4.965798 },
  { km: 24.602, lat: 37.653674, lon: -4.964181 },
  { km: 24.961, lat: 37.651594, lon: -4.961053 },
  { km: 25.140, lat: 37.650592, lon: -4.959468 },
  { km: 25.328, lat: 37.649560, lon: -4.957781 },
  { km: 25.606, lat: 37.648076, lon: -4.955248 },
  { km: 25.886, lat: 37.646632, lon: -4.952648 },
  { km: 26.487, lat: 37.643638, lon: -4.946968 },
  { km: 27.093, lat: 37.640630, lon: -4.941243 },
  { km: 27.315, lat: 37.639499, lon: -4.939162 },
  { km: 27.501, lat: 37.638521, lon: -4.937448 },
  { km: 27.678, lat: 37.637567, lon: -4.935847 },
  { km: 27.854, lat: 37.636589, lon: -4.934269 },
  { km: 28.041, lat: 37.635530, lon: -4.932630 },
  { km: 28.276, lat: 37.634155, lon: -4.930600 },
  { km: 28.512, lat: 37.632737, lon: -4.928616 },
  { km: 28.747, lat: 37.631279, lon: -4.926679 },
  { km: 28.973, lat: 37.629844, lon: -4.924869 },
  { km: 29.198, lat: 37.628374, lon: -4.923104 },
  { km: 29.434, lat: 37.626803, lon: -4.921312 },
  { km: 29.669, lat: 37.625195, lon: -4.919573 },
  { km: 29.895, lat: 37.623620, lon: -4.917957 },
  { km: 30.061, lat: 37.622436, lon: -4.916794 },
  { km: 30.238, lat: 37.621164, lon: -4.915593 },
  { km: 30.405, lat: 37.619945, lon: -4.914488 },
  { km: 30.571, lat: 37.618711, lon: -4.913411 },
  { km: 30.738, lat: 37.617461, lon: -4.912364 },
  { km: 30.905, lat: 37.616195, lon: -4.911346 },
  { km: 31.081, lat: 37.614839, lon: -4.910300 },
  { km: 31.248, lat: 37.613544, lon: -4.909343 },
  { km: 32.421, lat: 37.604336, lon: -4.902834 },
  { km: 33.597, lat: 37.595095, lon: -4.896311 },
  { km: 34.775, lat: 37.585841, lon: -4.889780 },
  { km: 35.956, lat: 37.576564, lon: -4.883235 },
  { km: 36.233, lat: 37.574367, lon: -4.881746 },
  { km: 37.190, lat: 37.566841, lon: -4.876440 },
  { km: 37.358, lat: 37.565512, lon: -4.875535 },
  { km: 37.516, lat: 37.564246, lon: -4.874712 },
  { km: 37.685, lat: 37.562887, lon: -4.873870 },
  { km: 37.843, lat: 37.561596, lon: -4.873109 },
  { km: 38.052, lat: 37.559870, lon: -4.872147 },
  { km: 38.262, lat: 37.558122, lon: -4.871237 },
  { km: 38.472, lat: 37.556357, lon: -4.870381 },
  { km: 38.682, lat: 37.554575, lon: -4.869580 },
  { km: 38.892, lat: 37.552779, lon: -4.868835 },
  { km: 39.102, lat: 37.550973, lon: -4.868147 },
  { km: 39.311, lat: 37.549154, lon: -4.867515 },
  { km: 39.521, lat: 37.547320, lon: -4.866939 },
  { km: 39.701, lat: 37.545738, lon: -4.866490 },
  { km: 39.881, lat: 37.544149, lon: -4.866082 },
  { km: 40.366, lat: 37.539860, lon: -4.865056 },
  { km: 40.614, lat: 37.537648, lon: -4.864597 },
  { km: 40.834, lat: 37.535687, lon: -4.864266 },
  { km: 41.044, lat: 37.533806, lon: -4.864013 },
  { km: 41.254, lat: 37.531919, lon: -4.863824 },
  { km: 41.464, lat: 37.530030, lon: -4.863699 },
  { km: 41.734, lat: 37.527598, lon: -4.863631 },
  { km: 42.014, lat: 37.525080, lon: -4.863671 },
  { km: 42.293, lat: 37.522562, lon: -4.863824 },
  { km: 42.563, lat: 37.520138, lon: -4.864078 },
  { km: 43.261, lat: 37.513897, lon: -4.864993 },
  { km: 43.965, lat: 37.507591, lon: -4.865930 },
  { km: 44.673, lat: 37.501257, lon: -4.866871 },
  { km: 45.383, lat: 37.494904, lon: -4.867815 },
  { km: 46.093, lat: 37.488550, lon: -4.868759 },
  { km: 46.803, lat: 37.482197, lon: -4.869702 },
  { km: 47.513, lat: 37.475844, lon: -4.870646 },
  { km: 48.223, lat: 37.469495, lon: -4.871587 },
  { km: 48.393, lat: 37.467971, lon: -4.871782 },
  { km: 48.563, lat: 37.466444, lon: -4.871937 },
  { km: 48.733, lat: 37.464915, lon: -4.872052 },
  { km: 48.903, lat: 37.463384, lon: -4.872126 },
  { km: 49.083, lat: 37.461763, lon: -4.872161 },
  { km: 49.273, lat: 37.460051, lon: -4.872149 },
  { km: 49.453, lat: 37.458430, lon: -4.872090 },
  { km: 49.643, lat: 37.456720, lon: -4.871980 },
  { km: 49.833, lat: 37.455013, lon: -4.871819 },
  { km: 50.013, lat: 37.453399, lon: -4.871620 },
  { km: 50.203, lat: 37.451699, lon: -4.871361 },
  { km: 50.383, lat: 37.450094, lon: -4.871070 },
  { km: 50.573, lat: 37.448406, lon: -4.870714 },
  { km: 50.763, lat: 37.446724, lon: -4.870309 },
  { km: 50.943, lat: 37.445139, lon: -4.869879 },
  { km: 51.133, lat: 37.443474, lon: -4.869378 },
  { km: 51.313, lat: 37.441906, lon: -4.868857 },
  { km: 51.503, lat: 37.440262, lon: -4.868261 },
  { km: 51.693, lat: 37.438629, lon: -4.867617 },
  { km: 51.873, lat: 37.437093, lon: -4.866962 },
  { km: 52.033, lat: 37.435738, lon: -4.866344 },
  { km: 52.193, lat: 37.434393, lon: -4.865693 },
  { km: 52.982, lat: 37.427789, lon: -4.862383 },
  { km: 53.782, lat: 37.421095, lon: -4.859028 },
  { km: 54.572, lat: 37.414484, lon: -4.855716 },
  { km: 55.370, lat: 37.407805, lon: -4.852371 },
  { km: 55.560, lat: 37.406226, lon: -4.851551 },
  { km: 55.740, lat: 37.404743, lon: -4.850726 },
  { km: 56.020, lat: 37.402475, lon: -4.849350 },
  { km: 56.307, lat: 37.400192, lon: -4.847823 },
  { km: 56.485, lat: 37.398800, lon: -4.846818 },
  { km: 57.620, lat: 37.390011, lon: -4.840262 },
  { km: 57.900, lat: 37.387807, lon: -4.838725 },
  { km: 58.180, lat: 37.385567, lon: -4.837269 },
  { km: 58.480, lat: 37.383130, lon: -4.835803 },
  { km: 59.155, lat: 37.377604, lon: -4.832631 },
  { km: 59.835, lat: 37.372033, lon: -4.829434 },
  { km: 60.501, lat: 37.366574, lon: -4.826302 },
  { km: 61.183, lat: 37.360989, lon: -4.823096 },
  { km: 61.327, lat: 37.359799, lon: -4.822436 },
  { km: 61.457, lat: 37.358718, lon: -4.821873 },
  { km: 62.449, lat: 37.350389, lon: -4.817808 },
  { km: 63.466, lat: 37.341849, lon: -4.813645 },
  { km: 64.456, lat: 37.333535, lon: -4.809594 },
  { km: 65.476, lat: 37.324970, lon: -4.805421 },
  { km: 66.486, lat: 37.316487, lon: -4.801290 },
  { km: 67.506, lat: 37.307921, lon: -4.797119 },
  { km: 68.524, lat: 37.299374, lon: -4.792958 },
  { km: 69.543, lat: 37.290814, lon: -4.788791 },
  { km: 69.724, lat: 37.289290, lon: -4.788079 },
  { km: 69.902, lat: 37.287767, lon: -4.787426 },
  { km: 70.072, lat: 37.286304, lon: -4.786856 },
  { km: 70.242, lat: 37.284830, lon: -4.786334 },
  { km: 70.421, lat: 37.283269, lon: -4.785839 },
  { km: 70.689, lat: 37.280908, lon: -4.785201 },
  { km: 71.345, lat: 37.275094, lon: -4.783875 },
  { km: 71.567, lat: 37.273132, lon: -4.783380 },
  { km: 71.877, lat: 37.270416, lon: -4.782579 },
  { km: 72.177, lat: 37.267811, lon: -4.781677 },
  { km: 72.357, lat: 37.266261, lon: -4.781079 },
  { km: 72.537, lat: 37.264722, lon: -4.780437 },
  { km: 72.717, lat: 37.263195, lon: -4.779752 },
  { km: 72.907, lat: 37.261597, lon: -4.778982 },
  { km: 73.087, lat: 37.260097, lon: -4.778210 },
  { km: 73.267, lat: 37.258612, lon: -4.777396 },
  { km: 73.447, lat: 37.257141, lon: -4.776541 },
  { km: 73.637, lat: 37.255605, lon: -4.775594 },
  { km: 73.927, lat: 37.253297, lon: -4.774061 },
  { km: 74.226, lat: 37.250966, lon: -4.772373 },
  { km: 74.523, lat: 37.248694, lon: -4.770585 },
  { km: 74.813, lat: 37.246538, lon: -4.768747 },
  { km: 75.113, lat: 37.244361, lon: -4.766741 },
  { km: 75.403, lat: 37.242316, lon: -4.764707 },
  { km: 75.693, lat: 37.240330, lon: -4.762583 },
  { km: 75.983, lat: 37.238407, lon: -4.760370 },
  { km: 76.233, lat: 37.236801, lon: -4.758394 },
  { km: 76.473, lat: 37.235307, lon: -4.756439 },
  { km: 76.723, lat: 37.233800, lon: -4.754344 },
  { km: 76.963, lat: 37.232403, lon: -4.752279 },
  { km: 77.163, lat: 37.231277, lon: -4.750519 },
  { km: 77.373, lat: 37.230133, lon: -4.748634 },
  { km: 77.533, lat: 37.229288, lon: -4.747173 },
  { km: 77.938, lat: 37.227193, lon: -4.743439 },
  { km: 78.198, lat: 37.225796, lon: -4.741088 },
  { km: 78.498, lat: 37.224110, lon: -4.738445 },
  { km: 78.808, lat: 37.222289, lon: -4.735797 },
  { km: 78.977, lat: 37.221259, lon: -4.734385 },
  { km: 79.157, lat: 37.220145, lon: -4.732921 },
  { km: 79.336, lat: 37.219006, lon: -4.731488 },
  { km: 79.506, lat: 37.217903, lon: -4.730158 },
  { km: 79.676, lat: 37.216778, lon: -4.728858 },
  { km: 79.856, lat: 37.215565, lon: -4.727512 },
  { km: 80.026, lat: 37.214397, lon: -4.726273 },
  { km: 80.206, lat: 37.213138, lon: -4.724993 },
  { km: 80.396, lat: 37.211786, lon: -4.723680 },
  { km: 80.586, lat: 37.210410, lon: -4.722407 },
  { km: 80.776, lat: 37.209011, lon: -4.721173 },
  { km: 80.976, lat: 37.207513, lon: -4.719919 },
  { km: 81.166, lat: 37.206069, lon: -4.718770 },
  { km: 81.366, lat: 37.204526, lon: -4.717605 },
  { km: 81.566, lat: 37.202961, lon: -4.716488 },
  { km: 81.756, lat: 37.201454, lon: -4.715472 },
  { km: 81.946, lat: 37.199929, lon: -4.714499 },
  { km: 82.136, lat: 37.198386, lon: -4.713570 },
  { km: 82.326, lat: 37.196827, lon: -4.712686 },
  { km: 82.526, lat: 37.195169, lon: -4.711804 },
  { km: 82.716, lat: 37.193578, lon: -4.711013 },
  { km: 82.916, lat: 37.191887, lon: -4.710231 },
  { km: 83.106, lat: 37.190268, lon: -4.709535 },
  { km: 83.306, lat: 37.188550, lon: -4.708854 },
  { km: 83.526, lat: 37.186646, lon: -4.708165 },
  { km: 83.746, lat: 37.184728, lon: -4.707539 },
  { km: 83.966, lat: 37.182797, lon: -4.706978 },
  { km: 84.186, lat: 37.180855, lon: -4.706482 },
  { km: 84.406, lat: 37.178902, lon: -4.706051 },
  { km: 84.626, lat: 37.176942, lon: -4.705685 },
  { km: 84.846, lat: 37.174974, lon: -4.705385 },
  { km: 85.066, lat: 37.173000, lon: -4.705150 },
  { km: 85.256, lat: 37.171292, lon: -4.705001 },
  { km: 85.435, lat: 37.169683, lon: -4.704909 },
  { km: 85.595, lat: 37.168241, lon: -4.704884 },
  { km: 85.755, lat: 37.166800, lon: -4.704917 },
  { km: 86.129, lat: 37.163434, lon: -4.705148 },
  { km: 86.290, lat: 37.161985, lon: -4.705274 },
  { km: 86.497, lat: 37.160132, lon: -4.705494 },
  { km: 86.697, lat: 37.158343, lon: -4.705770 },
  { km: 86.967, lat: 37.155939, lon: -4.706241 },
  { km: 87.227, lat: 37.153640, lon: -4.706801 },
  { km: 87.487, lat: 37.151358, lon: -4.707463 },
  { km: 87.757, lat: 37.149010, lon: -4.708260 },
  { km: 87.933, lat: 37.147488, lon: -4.708840 },
  { km: 88.749, lat: 37.140484, lon: -4.711625 },
  { km: 89.578, lat: 37.133365, lon: -4.714456 },
  { km: 90.404, lat: 37.126273, lon: -4.717275 },
  { km: 91.219, lat: 37.119269, lon: -4.720059 },
  { km: 91.439, lat: 37.117369, lon: -4.720763 },
  { km: 91.649, lat: 37.115539, lon: -4.721368 },
  { km: 91.878, lat: 37.113530, lon: -4.721961 },
  { km: 92.118, lat: 37.111415, lon: -4.722522 },
  { km: 92.331, lat: 37.109528, lon: -4.722963 },
  { km: 92.531, lat: 37.107747, lon: -4.723311 },
  { km: 92.735, lat: 37.105931, lon: -4.723594 },
  { km: 92.995, lat: 37.103599, lon: -4.723877 },
  { km: 93.242, lat: 37.101372, lon: -4.724078 },
  { km: 93.457, lat: 37.099443, lon: -4.724189 },
  { km: 93.627, lat: 37.097911, lon: -4.724230 },
  { km: 93.796, lat: 37.096382, lon: -4.724229 },
  { km: 93.975, lat: 37.094772, lon: -4.724183 },
  { km: 94.144, lat: 37.093252, lon: -4.724097 },
  { km: 94.332, lat: 37.091563, lon: -4.723954 },
  { km: 94.529, lat: 37.089790, lon: -4.723759 },
  { km: 94.707, lat: 37.088198, lon: -4.723543 },
  { km: 94.885, lat: 37.086611, lon: -4.723280 },
  { km: 95.121, lat: 37.084504, lon: -4.722853 },
  { km: 95.894, lat: 37.077656, lon: -4.721305 },
  { km: 96.663, lat: 37.070837, lon: -4.719764 },
  { km: 97.448, lat: 37.063872, lon: -4.718190 },
  { km: 98.221, lat: 37.057016, lon: -4.716642 },
  { km: 98.336, lat: 37.056011, lon: -4.716362 },
  { km: 98.432, lat: 37.055156, lon: -4.716166 },
  { km: 98.687, lat: 37.052887, lon: -4.715711 },
  { km: 98.942, lat: 37.050608, lon: -4.715341 },
  { km: 99.178, lat: 37.048498, lon: -4.715066 },
  { km: 99.403, lat: 37.046472, lon: -4.714856 },
  { km: 99.580, lat: 37.044883, lon: -4.714740 },
  { km: 99.766, lat: 37.043204, lon: -4.714672 },
  { km: 99.962, lat: 37.041436, lon: -4.714662 },
  { km: 100.168, lat: 37.039580, lon: -4.714713 },
  { km: 100.365, lat: 37.037814, lon: -4.714819 },
  { km: 100.580, lat: 37.035874, lon: -4.714997 },
  { km: 100.786, lat: 37.034027, lon: -4.715222 },
  { km: 100.983, lat: 37.032271, lon: -4.715488 },
  { km: 101.169, lat: 37.030610, lon: -4.715793 },
  { km: 101.355, lat: 37.028955, lon: -4.716152 },
  { km: 101.542, lat: 37.027308, lon: -4.716565 },
  { km: 101.728, lat: 37.025671, lon: -4.717035 },
  { km: 101.905, lat: 37.024130, lon: -4.717532 },
  { km: 102.111, lat: 37.022344, lon: -4.718163 },
  { km: 102.435, lat: 37.019560, lon: -4.719248 },
  { km: 102.729, lat: 37.017059, lon: -4.720350 },
  { km: 102.886, lat: 37.015740, lon: -4.720985 },
  { km: 103.936, lat: 37.006954, lon: -4.725360 },
  { km: 104.175, lat: 37.004930, lon: -4.726304 },
  { km: 104.365, lat: 37.003310, lon: -4.726992 },
  { km: 104.555, lat: 37.001677, lon: -4.727629 },
  { km: 104.745, lat: 37.000033, lon: -4.728220 },
  { km: 104.935, lat: 36.998378, lon: -4.728764 },
  { km: 105.165, lat: 36.996362, lon: -4.729357 },
  { km: 105.395, lat: 36.994333, lon: -4.729878 },
  { km: 106.025, lat: 36.988757, lon: -4.731206 },
  { km: 106.655, lat: 36.983179, lon: -4.732525 },
  { km: 107.265, lat: 36.977770, lon: -4.733748 },
  { km: 107.883, lat: 36.972288, lon: -4.734976 },
  { km: 108.079, lat: 36.970542, lon: -4.735333 },
  { km: 108.275, lat: 36.968792, lon: -4.735654 },
  { km: 108.422, lat: 36.967479, lon: -4.735855 },
  { km: 108.579, lat: 36.966074, lon: -4.736027 },
  { km: 108.755, lat: 36.964487, lon: -4.736170 },
  { km: 109.055, lat: 36.961794, lon: -4.736344 },
  { km: 109.345, lat: 36.959184, lon: -4.736493 },
  { km: 109.525, lat: 36.957562, lon: -4.736544 },
  { km: 109.695, lat: 36.956030, lon: -4.736545 },
  { km: 109.875, lat: 36.954408, lon: -4.736500 },
  { km: 110.145, lat: 36.951977, lon: -4.736396 },
  { km: 110.415, lat: 36.949546, lon: -4.736257 },
  { km: 110.915, lat: 36.945049, lon: -4.735909 },
  { km: 111.385, lat: 36.940828, lon: -4.735467 },
  { km: 111.615, lat: 36.938768, lon: -4.735185 },
  { km: 111.855, lat: 36.936624, lon: -4.734833 },
  { km: 112.135, lat: 36.934128, lon: -4.734365 },
  { km: 112.405, lat: 36.931729, lon: -4.733860 },
  { km: 112.625, lat: 36.929782, lon: -4.733393 },
  { km: 112.845, lat: 36.927844, lon: -4.732875 },
  { km: 113.085, lat: 36.925739, lon: -4.732259 },
  { km: 113.335, lat: 36.923555, lon: -4.731567 },
  { km: 113.665, lat: 36.920685, lon: -4.730596 },
  { km: 113.985, lat: 36.917914, lon: -4.729602 },
  { km: 114.305, lat: 36.915155, lon: -4.728557 },
  { km: 114.635, lat: 36.912323, lon: -4.727426 },
  { km: 114.915, lat: 36.909932, lon: -4.726422 },
  { km: 115.175, lat: 36.907725, lon: -4.725444 },
  { km: 115.505, lat: 36.904940, lon: -4.724144 },
  { km: 115.846, lat: 36.902072, lon: -4.722764 },
  { km: 115.972, lat: 36.901018, lon: -4.722216 },
  { km: 116.162, lat: 36.899453, lon: -4.721354 },
  { km: 116.172, lat: 36.899360, lon: -4.721341 },
  { km: 116.365, lat: 36.897799, lon: -4.720384 },
  { km: 116.485, lat: 36.896841, lon: -4.719759 },
  { km: 116.605, lat: 36.895897, lon: -4.719102 },
  { km: 116.725, lat: 36.894968, lon: -4.718413 },
  { km: 116.843, lat: 36.894070, lon: -4.717707 },
  { km: 117.237, lat: 36.891106, lon: -4.715277 },
  { km: 117.564, lat: 36.888690, lon: -4.713172 },
  { km: 117.761, lat: 36.887264, lon: -4.711850 },
  { km: 118.429, lat: 36.882502, lon: -4.707280 },
  { km: 119.044, lat: 36.878018, lon: -4.703226 },
  { km: 119.172, lat: 36.877067, lon: -4.702412 },
  { km: 119.309, lat: 36.876029, lon: -4.701571 },
  { km: 119.446, lat: 36.874974, lon: -4.700765 },
  { km: 119.574, lat: 36.873980, lon: -4.700048 },
  { km: 119.909, lat: 36.871322, lon: -4.698264 },
  { km: 120.106, lat: 36.869734, lon: -4.697283 },
  { km: 120.758, lat: 36.864400, lon: -4.694214 },
  { km: 121.419, lat: 36.858989, lon: -4.691105 },
  { km: 122.078, lat: 36.853600, lon: -4.688008 },
  { km: 122.749, lat: 36.848103, lon: -4.684854 },
  { km: 122.868, lat: 36.847122, lon: -4.684328 },
  { km: 122.995, lat: 36.846055, lon: -4.683796 },
  { km: 123.123, lat: 36.844976, lon: -4.683301 },
  { km: 123.251, lat: 36.843887, lon: -4.682844 },
  { km: 123.884, lat: 36.838419, lon: -4.680807 },
  { km: 124.533, lat: 36.832813, lon: -4.678738 },
  { km: 124.686, lat: 36.831498, lon: -4.678224 },
  { km: 124.824, lat: 36.830320, lon: -4.677714 },
  { km: 124.950, lat: 36.829262, lon: -4.677212 },
  { km: 125.636, lat: 36.823516, lon: -4.674366 },
  { km: 125.806, lat: 36.822103, lon: -4.673630 },
  { km: 126.115, lat: 36.819557, lon: -4.672229 },
  { km: 126.302, lat: 36.818004, lon: -4.671408 },
  { km: 126.866, lat: 36.813306, lon: -4.669012 },
  { km: 126.992, lat: 36.812247, lon: -4.668501 },
  { km: 127.099, lat: 36.811335, lon: -4.668096 },
  { km: 127.226, lat: 36.810245, lon: -4.667661 },
  { km: 127.353, lat: 36.809144, lon: -4.667276 },
  { km: 128.102, lat: 36.802606, lon: -4.665204 },
  { km: 128.871, lat: 36.795886, lon: -4.663092 },
  { km: 129.014, lat: 36.794647, lon: -4.662660 },
  { km: 129.142, lat: 36.793545, lon: -4.662221 },
  { km: 129.271, lat: 36.792459, lon: -4.661721 },
  { km: 129.475, lat: 36.790759, lon: -4.660841 },
  { km: 129.675, lat: 36.789113, lon: -4.659930 },
  { km: 129.865, lat: 36.787566, lon: -4.659021 },
  { km: 130.045, lat: 36.786116, lon: -4.658119 },
  { km: 130.235, lat: 36.784602, lon: -4.657127 },
  { km: 130.422, lat: 36.783122, lon: -4.656103 },
  { km: 130.599, lat: 36.781749, lon: -4.655105 },
  { km: 130.824, lat: 36.780020, lon: -4.653797 },
  { km: 130.967, lat: 36.778949, lon: -4.652889 },
  { km: 131.077, lat: 36.778157, lon: -4.652153 },
  { km: 131.237, lat: 36.777056, lon: -4.651002 },
  { km: 131.396, lat: 36.776024, lon: -4.649767 },
  { km: 132.565, lat: 36.768815, lon: -4.640210 },
  { km: 132.787, lat: 36.767491, lon: -4.638353 },
  { km: 133.000, lat: 36.766266, lon: -4.636507 },
  { km: 133.397, lat: 36.764063, lon: -4.633007 },
  { km: 133.507, lat: 36.763479, lon: -4.632014 },
  { km: 133.627, lat: 36.762871, lon: -4.630904 },
  { km: 133.747, lat: 36.762294, lon: -4.629770 },
  { km: 133.867, lat: 36.761749, lon: -4.628611 },
  { km: 134.961, lat: 36.756992, lon: -4.617869 },
  { km: 135.128, lat: 36.756211, lon: -4.616272 },
  { km: 135.285, lat: 36.755424, lon: -4.614810 },
  { km: 135.482, lat: 36.754370, lon: -4.613043 },
  { km: 135.678, lat: 36.753243, lon: -4.611349 },
  { km: 135.874, lat: 36.752044, lon: -4.609732 },
  { km: 136.084, lat: 36.750696, lon: -4.608087 },
  { km: 136.260, lat: 36.749522, lon: -4.606751 },
  { km: 136.447, lat: 36.748248, lon: -4.605390 },
  { km: 137.326, lat: 36.742139, lon: -4.599119 },
  { km: 137.463, lat: 36.741178, lon: -4.598159 },
  { km: 137.592, lat: 36.740254, lon: -4.597281 },
  { km: 137.820, lat: 36.738582, lon: -4.595806 },
  { km: 138.055, lat: 36.736797, lon: -4.594379 },
  { km: 138.241, lat: 36.735347, lon: -4.593324 },
  { km: 138.756, lat: 36.731287, lon: -4.590537 },
  { km: 138.883, lat: 36.730308, lon: -4.589804 },
  { km: 139.020, lat: 36.729278, lon: -4.588966 },
  { km: 139.208, lat: 36.727907, lon: -4.587732 },
  { km: 139.387, lat: 36.726647, lon: -4.586467 },
  { km: 139.577, lat: 36.725376, lon: -4.585046 },
  { km: 139.748, lat: 36.724292, lon: -4.583686 },
  { km: 139.918, lat: 36.723288, lon: -4.582254 },
  { km: 140.088, lat: 36.722359, lon: -4.580745 },
  { km: 140.271, lat: 36.721441, lon: -4.579041 },
  { km: 140.450, lat: 36.720621, lon: -4.577312 },
  { km: 140.600, lat: 36.719996, lon: -4.575823 },
  { km: 140.750, lat: 36.719428, lon: -4.574299 },
  { km: 141.141, lat: 36.718120, lon: -4.570236 },
  { km: 141.257, lat: 36.717708, lon: -4.569044 },
  { km: 141.382, lat: 36.717231, lon: -4.567770 },
  { km: 141.392, lat: 36.717225, lon: -4.567644 },
  { km: 141.581, lat: 36.716421, lon: -4.565784 },
  { km: 141.709, lat: 36.715825, lon: -4.564562 },
  { km: 141.846, lat: 36.715113, lon: -4.563301 },
  { km: 141.994, lat: 36.714275, lon: -4.562021 },
  { km: 142.593, lat: 36.710583, lon: -4.557122 },
  { km: 142.603, lat: 36.710507, lon: -4.557067 },
  { km: 142.768, lat: 36.709527, lon: -4.555672 },
  { km: 142.868, lat: 36.708962, lon: -4.554802 },
  { km: 143.007, lat: 36.708225, lon: -4.553538 },
  { km: 143.156, lat: 36.707509, lon: -4.552131 },
  { km: 143.305, lat: 36.706870, lon: -4.550668 },
  { km: 143.446, lat: 36.706335, lon: -4.549234 },
  { km: 143.526, lat: 36.706067, lon: -4.548406 },
  { km: 143.605, lat: 36.705825, lon: -4.547565 },
  { km: 143.685, lat: 36.705610, lon: -4.546712 },
  { km: 143.765, lat: 36.705422, lon: -4.545850 },
  { km: 143.845, lat: 36.705262, lon: -4.544980 },
  { km: 143.925, lat: 36.705129, lon: -4.544102 },
  { km: 144.004, lat: 36.705024, lon: -4.543218 },
  { km: 144.084, lat: 36.704947, lon: -4.542330 },
  { km: 144.194, lat: 36.704887, lon: -4.541104 },
  { km: 144.303, lat: 36.704880, lon: -4.539881 },
  { km: 144.850, lat: 36.705066, lon: -4.533772 },
  { km: 144.859, lat: 36.705091, lon: -4.533668 },
  { km: 144.999, lat: 36.705098, lon: -4.532095 },
  { km: 145.147, lat: 36.705053, lon: -4.530446 },
  { km: 145.304, lat: 36.704915, lon: -4.528696 },
  { km: 145.461, lat: 36.704683, lon: -4.526960 },
  { km: 145.625, lat: 36.704344, lon: -4.525170 },
  { km: 145.942, lat: 36.703579, lon: -4.521759 },
  { km: 145.951, lat: 36.703389, lon: -4.521703 },
  { km: 146.068, lat: 36.703258, lon: -4.520410 },
  { km: 146.251, lat: 36.702996, lon: -4.518389 },
  { km: 146.430, lat: 36.702839, lon: -4.516387 },
  { km: 146.590, lat: 36.702781, lon: -4.514600 },
  { km: 146.750, lat: 36.702799, lon: -4.512813 },
  { km: 147.460, lat: 36.703131, lon: -4.504875 },
  { km: 148.165, lat: 36.703457, lon: -4.496997 },
  { km: 148.243, lat: 36.703460, lon: -4.496119 },
  { km: 148.322, lat: 36.703432, lon: -4.495242 },
  { km: 148.400, lat: 36.703375, lon: -4.494367 },
  { km: 148.479, lat: 36.703286, lon: -4.493496 },
  { km: 148.596, lat: 36.703099, lon: -4.492201 },
  { km: 148.743, lat: 36.702796, lon: -4.490606 },
  { km: 149.654, lat: 36.700606, lon: -4.480774 },
  { km: 149.731, lat: 36.700356, lon: -4.479968 },
  { km: 149.799, lat: 36.700086, lon: -4.479291 },
  { km: 150.272, lat: 36.697853, lon: -4.474771 },
  { km: 150.352, lat: 36.697515, lon: -4.473983 },
  { km: 150.422, lat: 36.697261, lon: -4.473268 },
  { km: 150.532, lat: 36.696946, lon: -4.472104 },
  { km: 150.642, lat: 36.696735, lon: -4.470904 },
  { km: 150.751, lat: 36.696631, lon: -4.469683 },
  { km: 150.861, lat: 36.696635, lon: -4.468455 },
  { km: 150.921, lat: 36.696684, lon: -4.467788 },
  { km: 150.981, lat: 36.696764, lon: -4.467126 },
  { km: 151.041, lat: 36.696876, lon: -4.466470 },
  { km: 151.092, lat: 36.696998, lon: -4.465914 },
  { km: 151.140, lat: 36.697134, lon: -4.465408 },
  { km: 151.197, lat: 36.697327, lon: -4.464816 },
  { km: 151.307, lat: 36.697786, lon: -4.463725 },
  { km: 152.292, lat: 36.702446, lon: -4.454344 },
  { km: 152.408, lat: 36.703013, lon: -4.453254 },
  { km: 152.594, lat: 36.703959, lon: -4.451526 },
  { km: 152.694, lat: 36.704441, lon: -4.450581 },
  { km: 152.854, lat: 36.705163, lon: -4.449031 },
  { km: 153.052, lat: 36.705976, lon: -4.447057 },
  { km: 153.139, lat: 36.706358, lon: -4.446212 },
  { km: 153.753, lat: 36.709282, lon: -4.440375 },
  { km: 153.809, lat: 36.709507, lon: -4.439819 },
  { km: 154.145, lat: 36.711108, lon: -4.436625 },
  { km: 154.172, lat: 36.711219, lon: -4.436351 },
  { km: 154.200, lat: 36.711368, lon: -4.436107 },
  { km: 154.407, lat: 36.712355, lon: -4.434139 },
];

/**
 * Proyecta coordenadas GPS (lat, lon) sobre la poligonal de la línea y devuelve PK + distancia ortogonal en metros.
 */
export function projectGpsToPkWithDist(
  lat: number,
  lon: number
): { pk: number; distanceM: number } {
  if (Math.abs(lat) < 5 || Math.abs(lon) < 0.1) {
    return { pk: 0, distanceM: Infinity };
  }

  const cosLat = Math.cos((lat * Math.PI) / 180);
  let minSqDist = Infinity;
  let bestPk = 0;

  for (let i = 0; i < ROUTE_WAYPOINTS.length - 1; i++) {
    const p1 = ROUTE_WAYPOINTS[i];
    const p2 = ROUTE_WAYPOINTS[i + 1];

    const dLat = p2.lat - p1.lat;
    const dLon = (p2.lon - p1.lon) * cosLat;
    const segLenSq = dLat * dLat + dLon * dLon;

    let t = 0;
    if (segLenSq > 1e-12) {
      t = ((lat - p1.lat) * dLat + ((lon - p1.lon) * cosLat) * dLon) / segLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const projLat = p1.lat + t * dLat;
    const projLon = p1.lon + t * (p2.lon - p1.lon);
    const eLon = (lon - projLon) * cosLat;
    const distSq = (lat - projLat) * (lat - projLat) + eLon * eLon;

    if (distSq < minSqDist) {
      minSqDist = distSq;
      bestPk = p1.km + t * (p2.km - p1.km);
    }
  }

  return {
    pk: Math.max(MIN_ROUTE_KM, Math.min(MAX_ROUTE_KM, bestPk)),
    distanceM: Number.isFinite(minSqDist) ? Math.sqrt(minSqDist) * 111195 : Infinity,
  };
}

/**
 * Proyecta coordenadas GPS (lat, lon) sobre la poligonal de la línea y devuelve el PK exacto.
 */
export function projectGpsToPk(lat: number, lon: number): number {
  return projectGpsToPkWithDist(lat, lon).pk;
}

// ── Perfiles de velocidad estática reales extraídos de RailWorks ───────────────
export const SPEED_PROFILE_MALAGA: SpeedStep[] = [
  { km: -15.000, speed: 90 },  // Córdoba Central andenes / salida
  { km: -13.222, speed: 200 }, // Aceleración enlace Madrid-Sevilla
  { km: -12.899, speed: 250 }, // Tramo Córdoba → Bifurcación Málaga
  { km:   0.000, speed: 220 }, // Bifurcación Málaga AV (desvío)
  { km:   0.977, speed: 250 }, // Salida Bifurcación Málaga
  { km:   1.249, speed: 260 }, // Transición curva LAV
  { km:   2.393, speed: 250 }, // Curva hacia PB La Marota
  { km:   3.933, speed: 300 }, // Tronco LAV 300 km/h (La Marota → Santaella → Antequera)
  { km: 108.516, speed: 200 }, // Boca Norte Túnel de Abdalajís
  { km: 115.779, speed: 300 }, // Boca Sur Túnel de Abdalajís → Álora
  { km: 137.708, speed: 250 }, // Cártama
  { km: 139.697, speed: 220 }, // PB Campanillas
  { km: 148.046, speed: 150 }, // PAET Los Prados
  { km: 150.164, speed: 120 }, // Túnel San Jerónimo
  { km: 153.589, speed: 70 },  // Entrada Málaga M.Z.
  { km: 154.035, speed: 30 },  // Andenes Málaga María Zambrano
];

export const SPEED_PROFILE_CORDOBA: SpeedStep[] = [
  { km: 154.500, speed: 30 },  // Andenes y salida Málaga M.Z. hasta aguja de salida
  { km: 154.035, speed: 70 },  // Salida andenes Málaga M.Z.
  { km: 153.589, speed: 120 }, // Túnel San Jerónimo
  { km: 150.164, speed: 150 }, // PAET Los Prados
  { km: 148.046, speed: 220 }, // Salida Los Prados / Campanillas
  { km: 139.697, speed: 250 }, // Cártama
  { km: 137.708, speed: 300 }, // Álora → Boca Sur Abdalajís
  { km: 115.779, speed: 200 }, // Túnel de Abdalajís
  { km: 108.516, speed: 300 }, // Boca Norte Abdalajís → Antequera → Santaella → La Marota
  { km:   3.933, speed: 250 }, // Aproximación Bif. Málaga
  { km:   2.393, speed: 260 }, // Curva Bif. Málaga
  { km:   1.249, speed: 250 }, // Preaviso desvío Bif. Málaga
  { km:   0.977, speed: 220 }, // Bifurcación Málaga AV
  { km:   0.000, speed: 250 }, // Línea Madrid-Sevilla hacia Córdoba
  { km: -12.899, speed: 200 }, // Frenado llegada Córdoba
  { km: -13.222, speed: 90 },  // Entrada Córdoba Central
];

/**
 * Determina el nivel ETCS de la vía en función del PK y sentido de marcha:
 * - Málaga M.Z. (PK >= 153.5): Nivel 0 (Vías de estación y salida a 30 km/h hasta la señal)
 * - Troncal LAV (PK 0.0 a 153.5): Nivel 1 (Supervisión continua ETCS L1 desde Bif. Málaga AV)
 * - Enlace Córdoba → Bif. Málaga (PK < 0.0): STM (LZB / ASFA)
 */
export function getRouteLevelAtPk(pk: number, direction: 1 | -1): 'N0' | 'N1' | 'STM' {
  if (pk >= 153.5) {
    return 'N0'; // Estación de Málaga María Zambrano
  }
  if (pk >= 0.0) {
    return 'N1'; // Tronco de alta velocidad LAV Málaga - Córdoba
  }
  return 'STM'; // Tramo Córdoba Central - Bifurcación Málaga AV (LZB)
}

/**
 * Devuelve la velocidad estática de la línea para un PK y sentido dados.
 */
export function getStaticSpeedAtPk(pk: number, direction: 1 | -1): number {
  if (direction === 1) {
    let spd = 90;
    for (const step of SPEED_PROFILE_MALAGA) {
      if (pk >= step.km) spd = step.speed;
      else break;
    }
    return spd;
  } else {
    let spd = 30;
    for (const step of SPEED_PROFILE_CORDOBA) {
      if (pk <= step.km) spd = step.speed;
      else break;
    }
    return spd;
  }
}

/**
 * Devuelve los escalones de velocidad estática por delante hasta maxLookaheadM metros.
 */
export function getStaticSpeedRestrictionsAhead(
  posKm: number,
  direction: 1 | -1,
  maxLookaheadM: number = 32000,
): { distance: number; speed: number }[] {
  const result: { distance: number; speed: number }[] = [];

  if (direction === 1) {
    for (const step of SPEED_PROFILE_MALAGA) {
      if (step.km > posKm) {
        const distM = Math.round((step.km - posKm) * 1000);
        if (distM <= maxLookaheadM) {
          result.push({ distance: distM, speed: step.speed });
        }
      }
    }
  } else {
    for (const step of SPEED_PROFILE_CORDOBA) {
      if (step.km < posKm) {
        const distM = Math.round((posKm - step.km) * 1000);
        if (distM <= maxLookaheadM) {
          result.push({ distance: distM, speed: step.speed });
        }
      }
    }
  }

  return result.sort((a, b) => a.distance - b.distance);
}

// ── Eventos de infraestructura y vía extraídos de RailWorks (Línea 030) ────────
export const ROUTE_EVENTS: RouteEvent[] = [
  // ── Zonas Neutras (Sign_We8a / Sign_We9a en RailWorks Tracks.bin) ────────────
  { km:  -6.440, kmCordoba:  -5.960, type: 'zona_neutra', label: 'Zona Neutra Z2 - Guadalquivir',    icon: 'PL_05' },
  { km:  12.330, kmCordoba:  12.830, type: 'zona_neutra', label: 'Zona Neutra Z3 - La Marota',       icon: 'PL_05' },
  { km:  40.680, kmCordoba:  41.135, type: 'zona_neutra', label: 'Zona Neutra Z4 - Santaella',       icon: 'PL_05' },
  { km:  73.745, kmCordoba:  74.190, type: 'zona_neutra', label: 'Zona Neutra Z5 - La Roda',         icon: 'PL_05' },
  { km: 104.915, kmCordoba: 105.365, type: 'zona_neutra', label: 'Zona Neutra Z6 - Bif. Granada',    icon: 'PL_05' },
  { km: 135.930, kmCordoba: 136.580, type: 'zona_neutra', label: 'Zona Neutra Z7 - Cártama',         icon: 'PL_05' },

  // ── Túneles y Viaductos (ETCS_Tunnel / ETCS_Bridge en RailWorks Tracks.bin) ──
  { km: 108.500, kmCordoba: 115.800, type: 'tunel',    label: 'Túnel de Abdalajís',    icon: 'PL_012', icon2: 'PL_011' },
  { km: 151.212, kmCordoba: 151.277, type: 'viaducto', label: 'Viaducto Guadalhorce',  icon: 'PL_010' },
  { km: 151.770, kmCordoba: 153.695, type: 'tunel',    label: 'Túnel San Jerónimo',    icon: 'PL_012', icon2: 'PL_011' },

  // ── Bifurcaciones, Estaciones y PAETs ────────────────────────────────────────
  { km: 154.407, type: 'estacion',    label: 'Málaga María Zambrano',          icon: 'PL_25' },
  { km: 149.120, type: 'estacion',    label: 'PAET Los Prados',                icon: 'PL_25' },
  { km: 143.020, type: 'estacion',    label: 'PB Campanillas',                 icon: 'PL_25' },
  { km: 134.100, type: 'estacion',    label: 'PCA Cártama',                    icon: 'PL_25' },
  { km: 121.240, type: 'estacion',    label: 'PB Álora',                       icon: 'PL_25' },
  { km: 103.200, type: 'bifurcacion', label: 'Bifurcación Gobantes (Granada)', icon: 'PL_25' },
  { km:  96.570, type: 'estacion',    label: 'Estación Antequera-Santa Ana',   icon: 'PL_25' },
  { km:  78.200, type: 'estacion',    label: 'PCA La Roda de Andalucía',       icon: 'PL_25' },
  { km:  62.402, type: 'bifurcacion', label: 'Bifurcación Puente Genil',       icon: 'PL_25' },
  { km:  61.100, type: 'estacion',    label: 'Estación Puente Genil-Herrera',  icon: 'PL_25' },
  { km:  48.700, type: 'estacion',    label: 'PCA Herrera',                    icon: 'PL_25' },
  { km:  34.140, type: 'estacion',    label: 'PAET Santaella',                 icon: 'PL_25' },
  { km:  22.000, type: 'estacion',    label: 'PCA Écija',                      icon: 'PL_25' },
  { km:   7.405, type: 'estacion',    label: 'PB La Marota',                   icon: 'PL_25' },
  { km:   0.000, type: 'bifurcacion', label: 'Bifurcación Málaga AV',          icon: 'PL_25' },
  { km: -14.440, type: 'estacion',    label: 'Córdoba Central',                icon: 'PL_25' },

  // ── Transiciones y Señales Clave ─────────────────────────────────────────────
  { km: 154.020, type: 'velocidad', label: 'Señal Salida Andén Vía 3/4 (Málaga M.Z.)', icon: 'MO_03' },
  { km: 153.560, type: 'velocidad', label: 'Señal Salida Málaga M.Z. (Transición N1)', icon: 'MO_03' },
];

export function getRouteConfig(sentido: string, estacion: string) {
  const direction: 1 | -1 = sentido === 'S Málaga' ? 1 : -1;
  const startKm = STATION_KM[estacion] ?? (direction === 1 ? -14.44 : 154.407);

  const flatEvents: RouteEvent[] = [];

  for (const e of ROUTE_EVENTS) {
    if (e.kmCordoba !== undefined) {
      const entryKm = direction === 1 ? Math.min(e.km, e.kmCordoba) : Math.max(e.km, e.kmCordoba);
      const exitKm  = direction === 1 ? Math.max(e.km, e.kmCordoba) : Math.min(e.km, e.kmCordoba);

      // Portal de entrada (PL_012 túnel, PL_010 viaducto, PL_05 zona neutra)
      flatEvents.push({
        km: entryKm,
        kmCordoba: exitKm,
        type: e.type,
        label: `${e.label} (Inicio)`,
        icon: e.icon,
      });

      // Portal de salida
      flatEvents.push({
        km: exitKm,
        type: e.type,
        label: `${e.label} (Fin)`,
        icon: e.icon2 || (e.type === 'tunel' ? 'PL_011' : (e.type === 'zona_neutra' ? 'PL_07' : undefined)),
      });
    } else {
      flatEvents.push(e);
    }
  }

  const events = flatEvents.sort((a, b) => direction === 1 ? a.km - b.km : b.km - a.km);
  return { startKm, direction, events };
}
