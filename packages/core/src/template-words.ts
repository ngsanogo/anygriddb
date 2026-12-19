import type { NameLocale } from "./made-names";
import type { BaseTemplate } from "./templates";

/**
 * The words of the base templates in each language AnyGridDB writes in
 * but English, their source. Labels name tables, fields, links, views,
 * and forms; values fill options and sample rows. They are apart because
 * one English word can be both ("Industry", a field and an option).
 */
type Words = { labels: Record<string, string>; values: Record<string, string> };

const WORDS: Record<Exclude<NameLocale, "en">, Words> = {
  fr: {
    labels: {
      Companies: "Entreprises",
      Name: "Nom",
      Industry: "Secteur",
      Website: "Site web",
      City: "Ville",
      Contacts: "Contacts",
      Email: "Email",
      Phone: "Téléphone",
      Role: "Rôle",
      Deals: "Affaires",
      Title: "Titre",
      Amount: "Montant",
      Stage: "Étape",
      "Expected close": "Clôture prévue",
      Probability: "Probabilité",
      "Weighted amount": "Montant pondéré",
      Pipeline: "Pipeline",
      "Due dates": "Échéances",
      Company: "Entreprise",
      "Total amount": "Montant total",
      Projects: "Projets",
      Start: "Début",
      End: "Fin",
      Status: "Statut",
      Timeline: "Chronologie",
      Tasks: "Tâches",
      Task: "Tâche",
      "Due date": "Échéance",
      "Estimate (h)": "Estimation (h)",
      Priority: "Priorité",
      Board: "Tableau",
      Project: "Projet",
      "Workload (h)": "Charge (h)",
      "Task count": "Nombre de tâches",
      Suppliers: "Fournisseurs",
      "Lead time (days)": "Délai (jours)",
      Products: "Produits",
      Product: "Produit",
      SKU: "Référence",
      Stock: "Stock",
      "Reorder point": "Seuil de commande",
      "Unit price": "Prix unitaire",
      Reorder: "À commander",
      "Stock value": "Valeur du stock",
      Supplier: "Fournisseur",
      Tickets: "Tickets",
      Description: "Description",
      Severity: "Gravité",
      Assignee: "Responsable",
      "Reported on": "Signalé le",
      "No.": "N°",
      "By status": "Par statut",
      "Report an issue": "Signaler un problème",
      Sessions: "Sessions",
      Format: "Format",
      Calendar: "Calendrier",
      Venues: "Lieux",
      Venue: "Lieu",
      Capacity: "Capacité",
      Attendees: "Participants",
      Ticket: "Billet",
      Register: "S’inscrire",
      "Attendee count": "Nombre de participants",
      Positions: "Postes",
      Position: "Poste",
      Team: "Équipe",
      Open: "Ouvert",
      Candidates: "Candidats",
      "Applied on": "Candidature le",
      "Candidate count": "Nombre de candidats",
    },
    values: {
      Industry: "Industrie",
      Services: "Services",
      Public: "Public",
      Retail: "Commerce",
      "City of Sète": "Ville de Sète",
      Purchasing: "Achats",
      Executive: "Direction",
      Prospect: "Prospect",
      Qualified: "Qualifié",
      Proposal: "Proposition",
      Won: "Gagné",
      Lost: "Perdu",
      "Production line": "Ligne de production",
      "Annual audit": "Audit annuel",
      "Citizen portal": "Portail citoyen",
      "Not started": "Pas commencé",
      "In progress": "En cours",
      Completed: "Terminé",
      "Website redesign": "Refonte du site web",
      "Data migration": "Migration des données",
      "To do": "À faire",
      "In review": "En revue",
      Done: "Fait",
      Mockups: "Maquettes",
      Integration: "Intégration",
      "Acceptance testing": "Recette",
      "Central Office Supply": "Papeterie centrale",
      "A4 paper ream": "Ramette de papier A4",
      "Blue pens": "Stylos bleus",
      Minor: "Mineure",
      Major: "Majeure",
      Critical: "Critique",
      New: "Nouveau",
      Investigating: "En analyse",
      Fixed: "Corrigé",
      Closed: "Fermé",
      "CSV export is empty": "L’export CSV est vide",
      "Typo on the home page": "Coquille sur la page d’accueil",
      Talk: "Conférence",
      Workshop: "Atelier",
      Panel: "Table ronde",
      "Opening keynote": "Conférence d’ouverture",
      "Hands-on lab": "Atelier pratique",
      "Closing panel": "Table ronde de clôture",
      "Main hall": "Grande salle",
      "Workshop room": "Salle d’atelier",
      Standard: "Standard",
      Student: "Étudiant",
      Speaker: "Intervenant",
      Product: "Produit",
      Engineering: "Ingénierie",
      Operations: "Opérations",
      "Product designer": "Designer produit",
      "Backend engineer": "Développeur backend",
      Applied: "Candidature reçue",
      Screening: "Présélection",
      Interview: "Entretien",
      Offer: "Offre",
      Hired: "Embauché",
      Declined: "Refusé",
    },
  },
  de: {
    labels: {
      Companies: "Unternehmen",
      Name: "Name",
      Industry: "Branche",
      Website: "Webseite",
      City: "Stadt",
      Contacts: "Kontakte",
      Email: "E-Mail",
      Phone: "Telefon",
      Role: "Rolle",
      Deals: "Abschlüsse",
      Title: "Titel",
      Amount: "Betrag",
      Stage: "Phase",
      "Expected close": "Voraussichtlicher Abschluss",
      Probability: "Wahrscheinlichkeit",
      "Weighted amount": "Gewichteter Betrag",
      Pipeline: "Pipeline",
      "Due dates": "Fälligkeiten",
      Company: "Unternehmen",
      "Total amount": "Gesamtbetrag",
      Projects: "Projekte",
      Start: "Beginn",
      End: "Ende",
      Status: "Status",
      Timeline: "Zeitachse",
      Tasks: "Aufgaben",
      Task: "Aufgabe",
      "Due date": "Fälligkeit",
      "Estimate (h)": "Schätzung (h)",
      Priority: "Priorität",
      Board: "Tafel",
      Project: "Projekt",
      "Workload (h)": "Auslastung (h)",
      "Task count": "Anzahl Aufgaben",
      Suppliers: "Lieferanten",
      "Lead time (days)": "Lieferzeit (Tage)",
      Products: "Produkte",
      Product: "Produkt",
      SKU: "Artikelnummer",
      Stock: "Bestand",
      "Reorder point": "Meldebestand",
      "Unit price": "Stückpreis",
      Reorder: "Nachbestellen",
      "Stock value": "Bestandswert",
      Supplier: "Lieferant",
      Tickets: "Tickets",
      Description: "Beschreibung",
      Severity: "Schweregrad",
      Assignee: "Zuständige Person",
      "Reported on": "Gemeldet am",
      "No.": "Nr.",
      "By status": "Nach Status",
      "Report an issue": "Problem melden",
      Sessions: "Sitzungen",
      Format: "Format",
      Calendar: "Kalender",
      Venues: "Veranstaltungsorte",
      Venue: "Veranstaltungsort",
      Capacity: "Kapazität",
      Attendees: "Teilnehmende",
      Ticket: "Ticket",
      Register: "Anmelden",
      "Attendee count": "Anzahl Teilnehmende",
      Positions: "Stellen",
      Position: "Stelle",
      Team: "Team",
      Open: "Offen",
      Candidates: "Bewerber",
      "Applied on": "Beworben am",
      "Candidate count": "Anzahl Bewerber",
    },
    values: {
      Industry: "Industrie",
      Services: "Dienstleistungen",
      Public: "Öffentlich",
      Retail: "Einzelhandel",
      "City of Sète": "Stadt Sète",
      Purchasing: "Einkauf",
      Executive: "Geschäftsleitung",
      Prospect: "Interessent",
      Qualified: "Qualifiziert",
      Proposal: "Angebot",
      Won: "Gewonnen",
      Lost: "Verloren",
      "Production line": "Produktionslinie",
      "Annual audit": "Jahresprüfung",
      "Citizen portal": "Bürgerportal",
      "Not started": "Nicht begonnen",
      "In progress": "In Arbeit",
      Completed: "Abgeschlossen",
      "Website redesign": "Neugestaltung der Webseite",
      "Data migration": "Datenmigration",
      "To do": "Zu erledigen",
      "In review": "In Prüfung",
      Done: "Erledigt",
      Mockups: "Entwürfe",
      Integration: "Integration",
      "Acceptance testing": "Abnahme",
      "Central Office Supply": "Bürobedarf Zentral",
      "A4 paper ream": "Paket A4-Papier",
      "Blue pens": "Blaue Stifte",
      Minor: "Gering",
      Major: "Erheblich",
      Critical: "Kritisch",
      New: "Neu",
      Investigating: "In Analyse",
      Fixed: "Behoben",
      Closed: "Geschlossen",
      "CSV export is empty": "Der CSV-Export ist leer",
      "Typo on the home page": "Tippfehler auf der Startseite",
      Talk: "Vortrag",
      Workshop: "Workshop",
      Panel: "Podium",
      "Opening keynote": "Eröffnungsvortrag",
      "Hands-on lab": "Praxisworkshop",
      "Closing panel": "Abschlussdiskussion",
      "Main hall": "Großer Saal",
      "Workshop room": "Workshopraum",
      Standard: "Standard",
      Student: "Studierende",
      Speaker: "Vortragende",
      Product: "Produkt",
      Engineering: "Entwicklung",
      Operations: "Betrieb",
      "Product designer": "Produktdesigner",
      "Backend engineer": "Backend-Entwickler",
      Applied: "Eingegangen",
      Screening: "Vorauswahl",
      Interview: "Gespräch",
      Offer: "Angebot",
      Hired: "Eingestellt",
      Declined: "Abgelehnt",
    },
  },
};

/**
 * A template written in a language: what a person who reads the app in it
 * finds in the base it makes. Names (of tables, fields, links) stay as
 * they are, so views and rollups find what they name; a formula names its
 * fields by their labels, which follow.
 */
export function localizeTemplate(
  template: BaseTemplate,
  locale: NameLocale,
): BaseTemplate {
  if (locale === "en") return template;
  const { labels, values } = WORDS[locale];
  const label = (text: string) => labels[text] ?? text;
  const value = (text: string) => values[text] ?? text;
  const cell = (item: unknown): unknown =>
    typeof item === "string"
      ? value(item)
      : Array.isArray(item)
        ? item.map(cell)
        : item;
  return {
    ...template,
    tables: template.tables.map((table) => ({
      ...table,
      name: label(table.name),
      columns: table.columns.map((column) => {
        const config = column.config as
          { options?: Array<{ name: string }> } | undefined;
        return {
          ...column,
          ...(column.label ? { label: label(column.label) } : {}),
          ...(column.formulaSource
            ? {
                formulaSource: column.formulaSource.replace(
                  /\{([^{}]+)\}/g,
                  (_, name: string) => `{${label(name)}}`,
                ),
              }
            : {}),
          ...(config?.options
            ? {
                config: {
                  ...config,
                  options: config.options.map((option) => ({
                    ...option,
                    name: value(option.name),
                  })),
                },
              }
            : {}),
        };
      }),
      ...(table.rows
        ? {
            rows: table.rows.map(
              (row) =>
                Object.fromEntries(
                  Object.entries(row).map(([key, item]) => [key, cell(item)]),
                ) as typeof row,
            ),
          }
        : {}),
      ...(table.views
        ? {
            views: table.views.map((view) => {
              const form = view.config?.form as { title?: string } | undefined;
              return {
                ...view,
                name: label(view.name),
                ...(form?.title
                  ? {
                      config: {
                        ...view.config,
                        form: { ...form, title: label(form.title) },
                      },
                    }
                  : {}),
              };
            }),
          }
        : {}),
    })),
    ...(template.links
      ? {
          links: template.links.map((link) => ({
            ...link,
            label: label(link.label),
            inverseLabel: label(link.inverseLabel),
          })),
        }
      : {}),
    ...(template.computed
      ? {
          computed: template.computed.map((computed) => ({
            ...computed,
            label: label(computed.label),
          })),
        }
      : {}),
  };
}
