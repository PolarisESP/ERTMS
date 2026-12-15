/**
 * ModeIcons.ts
 * ────────────
 * Símbolos oficiales ERTMS/ETCS y STM (ASFA/LZB) según especificación ERA DMI (Subset-026).
 * Las imágenes oficiales convertidas desde BMP a PNG residen en /symbols/...
 */

export const MODE_ICONS: Record<string, string> = {
  // Símbolos de Nivel (Level)
  LE_01: '/symbols/Level/LE_01.png',        // Level 0
  LE_02: '/symbols/Level/LE_02.png',        // Level NTC
  LE_02_0: '/symbols/Level/LE_02_0.png',    // Level NTC 0
  LE_02_8: '/symbols/Level/LE_02_8.png',    // Level NTC 8
  LE_02_10: '/symbols/Level/LE_02_10.png',  // Level NTC LZB
  LE_02_11: '/symbols/Level/LE_02_11.png',  // Level NTC PZB
  LE_02_14: '/symbols/Level/LE_02_14.png',  // Level NTC ASFA / EBICAB
  LE_02_19: '/symbols/Level/LE_02_19.png',  // Level NTC TVM
  LE_02_26: '/symbols/Level/LE_02_26.png',  // Level NTC SHP
  LE_03: '/symbols/Level/LE_03.png',        // Level 1
  LE_04: '/symbols/Level/LE_04.png',        // Level 2
  LE_05: '/symbols/Level/LE_05.png',        // Level 3

  // Anuncios de transición de Nivel (Level Transition Announcements)
  LE_06: '/symbols/Level/LE_06.png',        // Level 0 announcement (-> 0)
  LE_07: '/symbols/Level/LE_07.png',        // Level NTC announcement (-> NTC)
  LE_08: '/symbols/Level/LE_08.png',        // Level NTC announcement (-> NTC)
  LE_08_0: '/symbols/Level/LE_08_0.png',    // Level NTC announcement
  LE_08_10: '/symbols/Level/LE_08_10.png',  // Level NTC LZB announcement (-> LZB)
  LE_08_11: '/symbols/Level/LE_08_11.png',  // Level NTC PZB announcement (-> PZB)
  LE_08_14: '/symbols/Level/LE_08_14.png',  // Level NTC ASFA announcement (-> ASFA)
  LE_08_19: '/symbols/Level/LE_08_19.png',  // Level NTC TVM announcement
  LE_08_26: '/symbols/Level/LE_08_26.png',  // Level NTC SHP announcement
  LE_09: '/symbols/Level/LE_09.png',        // Level NTC announcement (-> NTC)
  LE_09_10: '/symbols/Level/LE_09_10.png',  // Level 2 announcement LZB
  LE_10: '/symbols/Level/LE_10.png',        // Level 1 announcement (-> 1)
  LE_11: '/symbols/Level/LE_11.png',        // Level 1 announcement (-> 1)
  LE_12: '/symbols/Level/LE_12.png',        // Level 2 announcement (-> 2)
  LE_13: '/symbols/Level/LE_13.png',        // Level 2 announcement (-> 2)
  LE_14: '/symbols/Level/LE_14.png',        // Level 3 announcement (-> 3)
  LE_15: '/symbols/Level/LE_15.png',        // Level 3 announcement (-> 3)

  // Símbolos de Modo (Mode)
  MO_01: '/symbols/Mode/MO_01.png',        // Standby (SB)
  MO_02: '/symbols/Mode/MO_02.png',        // Shunting (SH)
  MO_03: '/symbols/Mode/MO_03.png',        // Full Supervision (FS)
  MO_04: '/symbols/Mode/MO_04.png',        // On Sight (OS)
  MO_05: '/symbols/Mode/MO_05.png',        // Staff Responsible (SR)
  MO_06: '/symbols/Mode/MO_06.png',
  MO_07: '/symbols/Mode/MO_07.png',
  MO_08: '/symbols/Mode/MO_08.png',        // Reversing (RV)
  MO_09: '/symbols/Mode/MO_09.png',        // Post Trip (PT)
  MO_10: '/symbols/Mode/MO_10.png',        // Trip (TR)
  MO_11: '/symbols/Mode/MO_11.png',        // Full Supervision frame
  MO_12: '/symbols/Mode/MO_12.png',        // Override (EO)
  MO_13: '/symbols/Mode/MO_13.png',        // System Failure (SF)
  MO_14: '/symbols/Mode/MO_14.png',        // Isolation (IS)
  MO_15: '/symbols/Mode/MO_15.png',        // Non Leading (NL)
  MO_16: '/symbols/Mode/MO_16.png',        // National System (SN / STM)
  MO_17: '/symbols/Mode/MO_17.png',        // Limited Supervision (LS)
  MO_18: '/symbols/Mode/MO_18.png',        // Passive Shunting (PS)
  MO_19: '/symbols/Mode/MO_19.png',        // Unfitted (UN)
  MO_20: '/symbols/Mode/MO_20.png',        // Sleeping (SL)
  MO_21: '/symbols/Mode/MO_21.png',
  MO_22: '/symbols/Mode/MO_22.png',

  // Peticiones del Maquinista (Driver Request)
  DR_01: '/symbols/Driver Request/DR_01.png',
  DR_02: '/symbols/Driver Request/DR_02.png',
  DR_03: '/symbols/Driver Request/DR_03.png',
  DR_04: '/symbols/Driver Request/DR_04.png',
  DR_05: '/symbols/Driver Request/DR_05.png',

  // Símbolos de Estado (Status)
  ST_01: '/symbols/Status/ST_01.png',      // Freno de servicio o emergencia activo
  ST_02: '/symbols/Status/ST_02.png',      // Adherencia baja (carril resbaladizo)
  ST_03: '/symbols/Status/ST_03.png',      // Conexión radio segura establecida
  ST_04: '/symbols/Status/ST_04.png',      // Conexión radio fallida / perdida
  ST_05: '/symbols/Status/ST_05.png',      // Reloj de arena
  ST_06: '/symbols/Status/ST_06.png',      // Retroceso permitido

  // Condiciones de vía (Track Conditions)
  TC_01: '/symbols/Track Conditions/TC_01.png',
  TC_02: '/symbols/Track Conditions/TC_02.png', // Pantógrafo bajado
  TC_03: '/symbols/Track Conditions/TC_03.png',
  TC_04: '/symbols/Track Conditions/TC_04.png', // Subir pantógrafo
  TC_05: '/symbols/Track Conditions/TC_05.png',
  TC_06: '/symbols/Track Conditions/TC_06.png',
  TC_07: '/symbols/Track Conditions/TC_07.png',
  TC_08: '/symbols/Track Conditions/TC_08.png',
  TC_09: '/symbols/Track Conditions/TC_09.png',
  TC_10: '/symbols/Track Conditions/TC_10.png',
  TC_11: '/symbols/Track Conditions/TC_11.png',
  TC_12: '/symbols/Track Conditions/TC_12.png',
  TC_13: '/symbols/Track Conditions/TC_13.png',
  TC_14: '/symbols/Track Conditions/TC_14.png',
  TC_15: '/symbols/Track Conditions/TC_15.png',
  TC_16: '/symbols/Track Conditions/TC_16.png',
  TC_17: '/symbols/Track Conditions/TC_17.png',
  TC_18: '/symbols/Track Conditions/TC_18.png',
  TC_19: '/symbols/Track Conditions/TC_19.png', // Túnel activo (cierre de trampillas)
  TC_20: '/symbols/Track Conditions/TC_20.png', // Salida de túnel
  TC_21: '/symbols/Track Conditions/TC_21.png',
  TC_22: '/symbols/Track Conditions/TC_22.png',
  TC_23: '/symbols/Track Conditions/TC_23.png',
  TC_24: '/symbols/Track Conditions/TC_24.png',
  TC_25: '/symbols/Track Conditions/TC_25.png',
  TC_26: '/symbols/Track Conditions/TC_26.png',
  TC_27: '/symbols/Track Conditions/TC_27.png',
  TC_28: '/symbols/Track Conditions/TC_28.png',
  TC_29: '/symbols/Track Conditions/TC_29.png',
  TC_30: '/symbols/Track Conditions/TC_30.png',
  TC_31: '/symbols/Track Conditions/TC_31.png',
  TC_32: '/symbols/Track Conditions/TC_32.png',
  TC_33: '/symbols/Track Conditions/TC_33.png',
  TC_34: '/symbols/Track Conditions/TC_34.png',
  TC_35: '/symbols/Track Conditions/TC_35.png', // Silbato de atención
  TC_36: '/symbols/Track Conditions/TC_36.png',
  TC_37: '/symbols/Track Conditions/TC_37.png',

  // Símbolos específicos STM Español (ASFA / EBICAB)
  STM_ASFA_P: '/symbols/STM/EBICAB_ASFA/asfap.png',
  STM_ASFA_ATP: '/symbols/STM/EBICAB_ASFA/atp_asfa.png',
  STM_ASFA_ICON: '/symbols/STM/EBICAB_ASFA/atp_icono.png',
  STM_ASFA_VL: '/symbols/STM/EBICAB_ASFA/atp_vl.png',
  STM_ASFA_MAN: '/symbols/STM/EBICAB_ASFA/man.png',
  STM_ASFA_BTS: '/symbols/STM/EBICAB_ASFA/bts.png',

  // Símbolos específicos STM Alemán / Español (LZB)
  STM_LZB_60: '/symbols/STM/LZB/60.png',
  STM_LZB_80: '/symbols/STM/LZB/80.png',
  STM_LZB_A: '/symbols/STM/LZB/A.png',
  STM_LZB_E: '/symbols/STM/LZB/E.png',
  STM_LZB_EB: '/symbols/STM/LZB/EB.png',
  STM_LZB_EL: '/symbols/STM/LZB/EL.png',
  STM_LZB_FIN: '/symbols/STM/LZB/FIN.png',
  STM_LZB_OE: '/symbols/STM/LZB/OE.png',
  STM_LZB_OP40: '/symbols/STM/LZB/OP40.png',
  STM_LZB_P: '/symbols/STM/LZB/P.png',
  STM_LZB_UE: '/symbols/STM/LZB/UE.png',
  STM_LZB_V40: '/symbols/STM/LZB/V40.png',

  // Vehículo y estado
  TRAIN_01: '/symbols/Status/ST_01.png',
  TRAIN_02: '/symbols/Status/ST_01.png',
  DOOR_01: '/symbols/Track Conditions/TC_20.png',
  DOOR_02: '/symbols/Track Conditions/TC_19.png',
  DY_01: '/symbols/Track Conditions/TC_02.png',
  DY_02: '/symbols/Track Conditions/TC_04.png',
  PL_012: '/symbols/Planning/PL_12.png',
  PL_011: '/symbols/Planning/PL_11.png',
  PL_010: '/symbols/Planning/PL_10.png',
  PL_05:  '/symbols/Planning/PL_05.png',
  PL_06:  '/symbols/Planning/PL_06.png',
  PL_07:  '/symbols/Planning/PL_07.png',
  PL_08:  '/symbols/Planning/PL_08.png',
  PL_25:  '/symbols/Planning/PL_25.png',
};
