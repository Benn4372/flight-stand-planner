import type { Flight } from './model'

// Every country flag-icons has a square flag for (ISO 3166-1 alpha-2, lowercase to
// match its file names), with English names from the browser.
const flagModules = import.meta.glob('../node_modules/flag-icons/flags/1x1/*.svg', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>

export const FLAG_URL: Record<string, string> = {}
for (const [path, url] of Object.entries(flagModules)) {
  const cc = path.split('/').pop()!.replace('.svg', '')
  if (/^[a-z]{2}$/.test(cc)) FLAG_URL[cc] = url
}

const NOT_COUNTRIES = new Set(['eu', 'un', 'xx'])
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
export const COUNTRIES: Record<string, string> = {}
for (const cc of Object.keys(FLAG_URL)) {
  if (NOT_COUNTRIES.has(cc)) continue
  let name = cc.toUpperCase()
  try { name = regionNames.of(cc.toUpperCase()) ?? name } catch { /* unknown code */ }
  if (name !== cc.toUpperCase()) COUNTRIES[cc] = name
}

// IATA airport code -> country: major and medium airports worldwide.
const AIRPORTS_BY_COUNTRY: Record<string, string> = {
  gb: 'LHR LGW STN LTN LCY SEN MAN BHX EDI GLA PIK BRS NCL LPL EMA LBA ABZ BFS BHD SOU CWL EXT INV NQY DSA NWI BOH HUY MME LDY KOI LSI SYY BRR NRL',
  je: 'JER', gg: 'GCI ACI', im: 'IOM', gi: 'GIB',
  ie: 'DUB ORK SNN NOC KIR',
  fr: 'CDG ORY BVA NCE LYS MRS TLS BOD NTE LIL SXB MPL BIQ BIA AJA CLY FSC BES RNS PUF PGF FNI CFE GNB CMF DNR LDE PIS CCF BZR RDZ ETZ TUF LRH EGC MLH TLN LIG LRT',
  de: 'FRA MUC BER DUS HAM CGN STR HAJ NUE LEJ DRS BRE DTM FMM HHN NRN PAD FKB SCN KSF ERF RLG FDH GWT LBC',
  nl: 'AMS EIN RTM GRQ MST',
  be: 'BRU CRL ANR LGG OST',
  lu: 'LUX',
  ch: 'ZRH GVA BSL BRN LUG SIR',
  at: 'VIE SZG INN GRZ LNZ KLU',
  es: 'MAD BCN PMI AGP ALC LPA TFS TFN IBZ VLC SVQ BIO ACE FUE MAH GRO REU SCQ VGO OVD SDR XRY GRX LEI MJV RMU SPC ZAZ VLL LCG PNA VIT EAS',
  pt: 'LIS OPO FAO FNC PDL TER PXO HOR',
  it: 'FCO CIA MXP LIN BGY VCE TSF NAP CTA PMO BLQ BRI CAG OLB AHO FLR PSA TRN VRN SUF BDS GOA TRS PEG AOI REG PSR CUF',
  mt: 'MLA',
  gr: 'ATH SKG HER CHQ RHO CFU KGS JMK JTR ZTH EFL KLX PVK MJT JSI SMI KVA',
  cy: 'LCA PFO ECN',
  tr: 'IST SAW AYT ADB ESB DLM BJV ADA TZX GZT',
  dk: 'CPH BLL AAL AAR', fo: 'FAE',
  se: 'ARN BMA GOT MMX NYO VST LLA UME OSD VBY KRN SDL',
  no: 'OSL TRF BGO SVG TRD TOS BOO AES KRS HAU EVE ALF LYR',
  fi: 'HEL TMP TKU OUL RVN KTT IVL VAA KUO JOE',
  is: 'KEF RKV AEY EGS',
  ee: 'TLL TAY', lv: 'RIX', lt: 'VNO KUN PLQ',
  pl: 'WAW WMI KRK GDN KTW WRO POZ RZE SZZ LUZ BZG LCJ SZY',
  cz: 'PRG BRQ OSR PED KLV',
  sk: 'BTS KSC TAT',
  hu: 'BUD DEB',
  si: 'LJU MBX',
  hr: 'ZAG SPU DBV ZAD PUY RJK BWK OSI',
  ba: 'SJJ TZL BNX OMO',
  rs: 'BEG INI', xk: 'PRN',
  me: 'TGD TIV', mk: 'SKP OHD', al: 'TIA',
  bg: 'SOF VAR BOJ PDV',
  ro: 'OTP CLJ TSR IAS SBZ BCM CND SUJ OMR CRA BAY',
  md: 'RMO KIV',
  ua: 'KBP IEV LWO ODS HRK',
  by: 'MSQ',
  ru: 'SVO DME VKO LED KGD AER',
  ge: 'TBS BUS KUT', am: 'EVN', az: 'GYD',

  // North America
  us: 'ATL LAX ORD DFW DEN JFK SFO SEA LAS MCO EWR CLT PHX IAH MIA BOS MSP FLL DTW PHL LGA BWI SLC SAN IAD DCA MDW TPA PDX HNL BNA AUS DAL STL HOU OAK SJC SMF MSY RDU SNA MCI CLE IND CMH PIT SAT CVG JAX RSW OGG BDL ONT PBI ABQ BUR MKE OMA ANC BOI RIC BUF TUS SDF OKC ELP MEM GEG ORF CHS LGB PSP TUL SAV ALB PVD SRQ PNS KOA LIH ITO BHM GSP DSM MHT ROC SYR GRR LIT ICT',
  ca: 'YYZ YVR YUL YYC YEG YOW YWG YHZ YQB YXE YQR YYJ YLW YTZ YQM YYT YXU YKF YHM YXY YZF',
  mx: 'MEX CUN GDL MTY TIJ SJD PVR BJX MID CUL HMO OAX VER CZM ZIH ACA HUX MZT CJS TRC SLP QRO AGU TLC PBC NLU CUU VSA TAM',
  gl: 'GOH SFJ', bm: 'BDA',

  // Caribbean and Central America
  cu: 'HAV VRA HOG SCU', do: 'PUJ SDQ STI POP LRM', jm: 'MBJ KIN', bs: 'NAS FPO', pr: 'SJU BQN PSE',
  ht: 'PAP', tt: 'POS TAB', bb: 'BGI', aw: 'AUA', cw: 'CUR', sx: 'SXM', lc: 'UVF', ag: 'ANU', kn: 'SKB',
  ky: 'GCM', tc: 'PLS', vi: 'STT STX', gp: 'PTP', mq: 'FDF', gd: 'GND', vc: 'SVD', dm: 'DOM', bq: 'BON',
  gt: 'GUA FRS', sv: 'SAL', hn: 'SAP TGU RTB XPL', ni: 'MGA', cr: 'SJO LIR', pa: 'PTY BLB DAV', bz: 'BZE',

  // South America
  br: 'GRU CGH VCP GIG SDU BSB CNF SSA REC FOR POA CWB BEL FLN MAO NAT VIX GYN CGB MCZ AJU JPA SLZ THE IGU NVT PMW CGR LDB',
  ar: 'EZE AEP COR MDZ BRC IGR SLA TUC NQN USH FTE REL MDQ ROS',
  cl: 'SCL PMC ANF IQQ CCP PUQ CJC ARI LSC ZCO IPC',
  co: 'BOG MDE CLO CTG BAQ SMR BGA PEI ADZ CUC',
  pe: 'LIM CUZ AQP IQT PIU TRU JUL TPP', ec: 'UIO GYE GPS CUE', bo: 'VVI LPB CBB', py: 'ASU', uy: 'MVD PDP',
  ve: 'CCS MAR VLN BLA PMV', gy: 'GEO', sr: 'PBM', gf: 'CAY', fk: 'MPN',

  // Middle East
  ae: 'DXB AUH SHJ DWC RKT', qa: 'DOH', sa: 'RUH JED DMM MED AHB TIF TUU ELQ GIZ ABT', kw: 'KWI', bh: 'BAH',
  om: 'MCT SLL', il: 'TLV ETM', jo: 'AMM AQJ', lb: 'BEY', iq: 'BGW EBL BSR NJF ISU', ir: 'IKA THR MHD SYZ IFN TBZ KIH',
  ye: 'SAH ADE', sy: 'DAM ALP', ps: 'GZA',

  // Africa
  eg: 'CAI HRG SSH LXR ASW HBE RMF SPX', ma: 'CMN RAK AGA FEZ TNG RBA NDR OUD ESU', dz: 'ALG ORN CZL',
  tn: 'TUN DJE MIR NBE SFA', ly: 'MJI BEN', za: 'JNB CPT DUR PLZ ELS BFN GRJ MQP', ng: 'LOS ABV PHC KAN ENU',
  ke: 'NBO MBA KIS WIL', et: 'ADD', tz: 'DAR JRO ZNZ', gh: 'ACC KMS', sn: 'DSS', ci: 'ABJ', cm: 'DLA NSI',
  ug: 'EBB', rw: 'KGL', ao: 'LAD NBJ', mz: 'MPM BEW', zm: 'LUN LVI', zw: 'HRE VFA BUQ', na: 'WDH', bw: 'GBE',
  mu: 'MRU', sc: 'SEZ', mg: 'TNR NOS', re: 'RUN', cv: 'SID RAI BVC', sd: 'KRT', dj: 'JIB', cd: 'FIH FBM',
  cg: 'BZV PNR', ga: 'LBV', ml: 'BKO', bf: 'OUA', ne: 'NIM', tg: 'LFW', bj: 'COO', gm: 'BJL', gn: 'CKY',
  sl: 'FNA', lr: 'ROB', mr: 'NKC', mw: 'LLW BLZ', so: 'MGQ', er: 'ASM', ss: 'JUB', td: 'NDJ', ls: 'MSU',
  sz: 'SHO', km: 'HAH', st: 'TMS', gq: 'SSG',

  // Asia
  cn: 'PEK PKX PVG SHA CAN SZX CTU TFU KMG XIY CKG HGH NKG XMN WUH CSX TAO CGO TSN HAK SYX URC DLC SHE HRB TNA FOC NNG KWE LHW HFE TYN CGQ KWL SJW HET NGB WNZ LXA ZUH JJN YNT INC XNN',
  hk: 'HKG', mo: 'MFM', tw: 'TPE TSA KHH RMQ TNN',
  jp: 'HND NRT KIX ITM NGO FUK CTS OKA KOJ HIJ SDJ KMJ KMQ OIT NGS MYJ TAK AOJ AKJ ISG UKB',
  kr: 'ICN GMP PUS CJU TAE CJJ KWJ', kp: 'FNJ', mn: 'UBN',
  in: 'DEL BOM BLR MAA CCU HYD COK AMD GOI GOX PNQ TRV JAI LKO GAU IXC ATQ SXR VNS PAT BBI NAG IXB IDR CCJ IXE IXM CJB VTZ RPR IXR SAG',
  pk: 'KHI LHE ISB PEW MUX SKT UET', bd: 'DAC CGP ZYL', lk: 'CMB HRI', np: 'KTM PKR', bt: 'PBH', mv: 'MLE GAN',
  af: 'KBL', th: 'BKK DMK HKT CNX USM KBV HDY CEI UTP', vn: 'SGN HAN DAD CXR PQC HPH HUI VCA VII DLI',
  my: 'KUL BKI KCH PEN LGK JHB MYY SZB TWU', sg: 'SIN', id: 'CGK DPS SUB UPG KNO BPN JOG YIA SRG BDO PLM BTH PKU LOP MDC DJJ HLP',
  ph: 'MNL CEB DVO CRK ILO KLO PPS TAG BCD', kh: 'PNH REP KTI', la: 'VTE LPQ', mm: 'RGN MDL NYT', bn: 'BWN', tl: 'DIL',
  kz: 'ALA NQZ CIT SCO GUW AKX', uz: 'TAS SKD BHK UGC', kg: 'FRU OSS', tj: 'DYU LBD', tm: 'ASB',

  // Oceania
  au: 'SYD MEL BNE PER ADL OOL CNS CBR HBA DRW TSV MCY AVV NTL ASP LST BME PPP ROK MKY',
  nz: 'AKL WLG CHC ZQN DUD NSN NPL ROT PMR', fj: 'NAN SUV', pf: 'PPT BOB', nc: 'NOU', pg: 'POM LAE',
  ws: 'APW', to: 'TBU', vu: 'VLI', sb: 'HIR', gu: 'GUM', mp: 'SPN', ck: 'RAR', ki: 'TRW', fm: 'PNI', mh: 'MAJ', pw: 'ROR',
}

export const AIRPORT_COUNTRY: Record<string, string> = {}
for (const [cc, codes] of Object.entries(AIRPORTS_BY_COUNTRY)) {
  for (const code of codes.split(' ')) AIRPORT_COUNTRY[code] = cc
}

export function countryForAirport(code: string): string | null {
  return AIRPORT_COUNTRY[code.trim().toUpperCase()] ?? null
}

/** A flight's country: the manual choice, or looked up from its airport code. */
export const countryOf = (f: Flight) => f.country ?? countryForAirport(f.airport)
