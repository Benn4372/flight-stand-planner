import type { Flight } from './model'

// European countries (ISO 3166-1 alpha-2, lowercase to match flag-icons file names)
export const COUNTRIES: Record<string, string> = {
  al: 'Albania', ad: 'Andorra', am: 'Armenia', at: 'Austria', az: 'Azerbaijan',
  by: 'Belarus', be: 'Belgium', ba: 'Bosnia & Herzegovina', bg: 'Bulgaria',
  hr: 'Croatia', cy: 'Cyprus', cz: 'Czechia', dk: 'Denmark', ee: 'Estonia',
  fo: 'Faroe Islands', fi: 'Finland', fr: 'France', ge: 'Georgia', de: 'Germany',
  gi: 'Gibraltar', gr: 'Greece', gg: 'Guernsey', hu: 'Hungary', is: 'Iceland',
  ie: 'Ireland', im: 'Isle of Man', it: 'Italy', je: 'Jersey', xk: 'Kosovo',
  lv: 'Latvia', li: 'Liechtenstein', lt: 'Lithuania', lu: 'Luxembourg',
  mt: 'Malta', md: 'Moldova', mc: 'Monaco', me: 'Montenegro', nl: 'Netherlands',
  mk: 'North Macedonia', no: 'Norway', pl: 'Poland', pt: 'Portugal',
  ro: 'Romania', ru: 'Russia', sm: 'San Marino', rs: 'Serbia', sk: 'Slovakia',
  si: 'Slovenia', es: 'Spain', se: 'Sweden', ch: 'Switzerland', tr: 'Türkiye',
  ua: 'Ukraine', gb: 'United Kingdom', va: 'Vatican City',
}

// IATA airport code -> country, for European airports.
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

// Flag images (square versions, shown as circles). Only European flags are bundled.
const flagModules = import.meta.glob(
  '../node_modules/flag-icons/flags/1x1/{al,ad,am,at,az,by,be,ba,bg,hr,cy,cz,dk,ee,fo,fi,fr,ge,de,gi,gr,gg,hu,is,ie,im,it,je,xk,lv,li,lt,lu,mt,md,mc,me,nl,mk,no,pl,pt,ro,ru,sm,rs,sk,si,es,se,ch,tr,ua,gb,va}.svg',
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>

export const FLAG_URL: Record<string, string> = {}
for (const [path, url] of Object.entries(flagModules)) {
  const cc = path.split('/').pop()!.replace('.svg', '')
  FLAG_URL[cc] = url
}
