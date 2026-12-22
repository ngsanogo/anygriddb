// What this browser kept under the product's former name, before 0.32.0,
// goes on under today's: the theme, the language, the side panel.
try {
  var kept = window.localStorage;
  [
    ["ag_theme", "tableurdb_theme"],
    ["ag_locale", "tableurdb_locale"],
    ["ag_sidebar_collapsed", "tableurdb_sidebar_collapsed"],
    ["ag_sidebar_width", "tableurdb_sidebar_width"],
    ["ag_grid_tips", "tableurdb_grid_tips"],
    ["ag_product_tour", "tableurdb_product_tour"],
    ["ag_announcement_dismissed", "tableurdb_announcement_dismissed"],
    ["ag.admin.pageSize", "tableurdb.admin.pageSize"],
  ].forEach(function (names) {
    var value = kept.getItem(names[0]);
    if (value === null) return;
    if (kept.getItem(names[1]) === null) kept.setItem(names[1], value);
    kept.removeItem(names[0]);
  });
} catch (error) {
  // Storage can be blocked: there is nothing to carry over.
}

// Applies the stored theme before the first paint. The same rule as
// lib/theme.tsx, which takes over once the app has loaded.
try {
  var stored = window.localStorage.getItem("tableurdb_theme");
  var dark =
    stored === "dark" ||
    (stored !== "light" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
} catch (error) {
  // Storage can be blocked: the app applies the system theme itself.
}

// Says the page's language before the app does, for what the page shows
// while the app has not drawn (index.html). The same rule as lib/i18n.tsx:
// the language the person picked, or the first of the browser's that the
// app speaks, or English. A region tag uses its language (de-AT is de).
var SPOKEN = { en: 1, fr: 1, de: 1, es: 1, pt: 1 };
function languageOf(tag) {
  var primary = String(tag).toLowerCase().split("-")[0];
  return Object.prototype.hasOwnProperty.call(SPOKEN, primary) ? primary : null;
}
var spoken = null;
try {
  var picked = window.localStorage.getItem("tableurdb_locale");
  if (picked) spoken = languageOf(picked);
} catch (error) {
  // Storage can be blocked: the browser's languages decide.
}
var asked =
  navigator.languages && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language];
for (var index = 0; spoken === null && index < asked.length; index += 1) {
  spoken = languageOf(asked[index]);
}
document.documentElement.lang = spoken || "en";
