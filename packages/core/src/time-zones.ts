/**
 * The names the time zone database (IANA) keeps only as links to another:
 * a place renamed, a country's or a clock's name of before 1993. A browser
 * may still send one: those built on ICU say `Asia/Calcutta` in India and
 * `Europe/Kiev` in Ukraine. A database whose system installs the current
 * names alone knows none of them: PostgreSQL refuses the statement, or
 * takes `CET` for an abbreviation with no summer time, and MariaDB answers
 * nothing. Each is read under its current name.
 *
 * From the links of the time zone database, 2026f, in the public domain.
 */
const FORMER_NAMES: ReadonlyArray<readonly [current: string, former: string]> =
  [
    ["Africa/Asmara", "Africa/Asmera"],
    ["Africa/Cairo", "Egypt"],
    ["Africa/Tripoli", "Libya"],
    ["America/Adak", "US/Aleutian"],
    ["America/Anchorage", "US/Alaska"],
    ["America/Argentina/Buenos_Aires", "America/Buenos_Aires"],
    [
      "America/Argentina/Catamarca",
      "America/Argentina/ComodRivadavia America/Catamarca",
    ],
    ["America/Argentina/Cordoba", "America/Cordoba America/Rosario"],
    ["America/Argentina/Jujuy", "America/Jujuy"],
    ["America/Argentina/Mendoza", "America/Mendoza"],
    ["America/Chicago", "CST6CDT US/Central"],
    ["America/Denver", "MST7MDT Navajo US/Mountain"],
    ["America/Detroit", "US/Michigan"],
    ["America/Edmonton", "Canada/Mountain"],
    ["America/Halifax", "Canada/Atlantic"],
    ["America/Havana", "Cuba"],
    [
      "America/Indiana/Indianapolis",
      "America/Fort_Wayne America/Indianapolis US/East-Indiana",
    ],
    ["America/Indiana/Knox", "America/Knox_IN US/Indiana-Starke"],
    ["America/Jamaica", "Jamaica"],
    ["America/Kentucky/Louisville", "America/Louisville"],
    ["America/Los_Angeles", "PST8PDT US/Pacific"],
    ["America/Manaus", "Brazil/West"],
    ["America/Mazatlan", "Mexico/BajaSur"],
    ["America/Mexico_City", "Mexico/General"],
    ["America/New_York", "EST5EDT US/Eastern"],
    ["America/Noronha", "Brazil/DeNoronha"],
    ["America/Nuuk", "America/Godthab"],
    ["America/Panama", "EST"],
    ["America/Phoenix", "MST US/Arizona"],
    ["America/Regina", "Canada/Saskatchewan"],
    ["America/Rio_Branco", "Brazil/Acre"],
    ["America/Santiago", "Chile/Continental"],
    ["America/Sao_Paulo", "Brazil/East"],
    ["America/St_Johns", "Canada/Newfoundland"],
    ["America/Tijuana", "Mexico/BajaNorte"],
    ["America/Toronto", "Canada/Eastern"],
    ["America/Vancouver", "Canada/Pacific"],
    ["America/Whitehorse", "Canada/Yukon"],
    ["America/Winnipeg", "Canada/Central"],
    ["Antarctica/McMurdo", "Antarctica/South_Pole"],
    ["Asia/Ashgabat", "Asia/Ashkhabad"],
    ["Asia/Dhaka", "Asia/Dacca"],
    ["Asia/Ho_Chi_Minh", "Asia/Saigon"],
    ["Asia/Hong_Kong", "Hongkong"],
    ["Asia/Jerusalem", "Israel"],
    ["Asia/Kathmandu", "Asia/Katmandu"],
    ["Asia/Kolkata", "Asia/Calcutta"],
    ["Asia/Macau", "Asia/Macao"],
    ["Asia/Makassar", "Asia/Ujung_Pandang"],
    ["Asia/Seoul", "ROK"],
    ["Asia/Shanghai", "Asia/Chungking PRC"],
    ["Asia/Singapore", "Singapore"],
    ["Asia/Taipei", "ROC"],
    ["Asia/Tehran", "Iran"],
    ["Asia/Thimphu", "Asia/Thimbu"],
    ["Asia/Tokyo", "Japan"],
    ["Asia/Ulaanbaatar", "Asia/Choibalsan Asia/Ulan_Bator"],
    ["Asia/Yangon", "Asia/Rangoon"],
    ["Atlantic/Faroe", "Atlantic/Faeroe"],
    ["Atlantic/Reykjavik", "Iceland"],
    ["Australia/Adelaide", "Australia/South"],
    ["Australia/Brisbane", "Australia/Queensland"],
    ["Australia/Darwin", "Australia/North"],
    ["Australia/Hobart", "Australia/Tasmania"],
    ["Australia/Lord_Howe", "Australia/LHI"],
    ["Australia/Melbourne", "Australia/Victoria"],
    ["Australia/Perth", "Australia/West"],
    ["Australia/Sydney", "Australia/ACT Australia/NSW"],
    ["Etc/GMT", "GMT+0 GMT-0 GMT0 Greenwich"],
    ["Etc/UTC", "UCT Universal Zulu"],
    ["Europe/Athens", "EET"],
    ["Europe/Brussels", "CET MET"],
    ["Europe/Dublin", "Eire"],
    ["Europe/Istanbul", "Turkey"],
    ["Europe/Kyiv", "Europe/Kiev Europe/Uzhgorod Europe/Zaporozhye"],
    ["Europe/Lisbon", "Portugal WET"],
    ["Europe/London", "GB GB-Eire"],
    ["Europe/Moscow", "W-SU"],
    ["Europe/Warsaw", "Poland"],
    ["Pacific/Auckland", "NZ"],
    ["Pacific/Chatham", "NZ-CHAT"],
    ["Pacific/Chuuk", "Pacific/Truk"],
    ["Pacific/Easter", "Chile/EasterIsland"],
    ["Pacific/Honolulu", "HST US/Hawaii"],
    ["Pacific/Kanton", "Pacific/Enderbury"],
    ["Pacific/Kwajalein", "Kwajalein"],
    ["Pacific/Pago_Pago", "US/Samoa"],
    ["Pacific/Pohnpei", "Pacific/Ponape"],
  ];

const CURRENT: ReadonlyMap<string, string> = new Map(
  FORMER_NAMES.flatMap(([current, former]) =>
    former.split(" ").map((name) => [name, current] as const),
  ),
);

/** Every former name, for what holds them to a server's own list. */
export function formerZones(): string[] {
  return [...CURRENT.keys()];
}

/** Whether `name` is one a zone had, whatever its characters. */
export function isFormerZone(name: string): boolean {
  return CURRENT.has(name);
}

/** The current name of a zone, for a database to read: its own if it has no other. */
export function currentZone(name: string): string {
  return CURRENT.get(name) ?? name;
}

/** Zones renamed since 2016, which an old server's tables hold as they were. */
const RENAMED_LATELY: ReadonlyMap<string, string> = new Map([
  ["America/Nuuk", "America/Godthab"],
  ["Asia/Yangon", "Asia/Rangoon"],
  ["Europe/Kyiv", "Europe/Kiev"],
  ["Pacific/Kanton", "Pacific/Enderbury"],
]);

/** The name a server older than a zone's renaming may know it by, if any. */
export function earlierZone(name: string): string | undefined {
  return RENAMED_LATELY.get(currentZone(name));
}
