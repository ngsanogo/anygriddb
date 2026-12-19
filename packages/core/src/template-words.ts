import type { NameLocale } from "./made-names";
import type { BaseTemplate } from "./templates";

/**
 * The words of the base templates in each language AnyGridDB writes in
 * but English, their source. Labels name tables, fields, links, views,
 * and forms; values fill options and sample rows. They are apart because
 * one English word can be both ("Industry", a field and an option).
 */
type Words = Record<string, Record<Exclude<NameLocale, "en">, string>>;

const LABELS: Words = {
  Companies: { fr: "Entreprises", de: "Unternehmen", es: "Empresas" },
  Name: { fr: "Nom", de: "Name", es: "Nombre" },
  Industry: { fr: "Secteur", de: "Branche", es: "Sector" },
  Website: { fr: "Site web", de: "Webseite", es: "Sitio web" },
  City: { fr: "Ville", de: "Stadt", es: "Ciudad" },
  Contacts: { fr: "Contacts", de: "Kontakte", es: "Contactos" },
  Email: { fr: "Email", de: "E-Mail", es: "Correo" },
  Phone: { fr: "Téléphone", de: "Telefon", es: "Teléfono" },
  Role: { fr: "Rôle", de: "Rolle", es: "Rol" },
  Deals: { fr: "Affaires", de: "Abschlüsse", es: "Negocios" },
  Title: { fr: "Titre", de: "Titel", es: "Título" },
  Amount: { fr: "Montant", de: "Betrag", es: "Importe" },
  Stage: { fr: "Étape", de: "Phase", es: "Etapa" },
  "Expected close": {
    fr: "Clôture prévue",
    de: "Voraussichtlicher Abschluss",
    es: "Cierre previsto",
  },
  Probability: {
    fr: "Probabilité",
    de: "Wahrscheinlichkeit",
    es: "Probabilidad",
  },
  "Weighted amount": {
    fr: "Montant pondéré",
    de: "Gewichteter Betrag",
    es: "Importe ponderado",
  },
  Pipeline: { fr: "Pipeline", de: "Pipeline", es: "Embudo" },
  "Due dates": { fr: "Échéances", de: "Fälligkeiten", es: "Vencimientos" },
  Company: { fr: "Entreprise", de: "Unternehmen", es: "Empresa" },
  "Total amount": {
    fr: "Montant total",
    de: "Gesamtbetrag",
    es: "Importe total",
  },
  Projects: { fr: "Projets", de: "Projekte", es: "Proyectos" },
  Start: { fr: "Début", de: "Beginn", es: "Inicio" },
  End: { fr: "Fin", de: "Ende", es: "Fin" },
  Status: { fr: "Statut", de: "Status", es: "Estado" },
  Timeline: { fr: "Chronologie", de: "Zeitachse", es: "Cronología" },
  Tasks: { fr: "Tâches", de: "Aufgaben", es: "Tareas" },
  Task: { fr: "Tâche", de: "Aufgabe", es: "Tarea" },
  "Due date": { fr: "Échéance", de: "Fälligkeit", es: "Fecha límite" },
  "Estimate (h)": {
    fr: "Estimation (h)",
    de: "Schätzung (h)",
    es: "Estimación (h)",
  },
  Priority: { fr: "Priorité", de: "Priorität", es: "Prioridad" },
  Board: { fr: "Tableau", de: "Tafel", es: "Tablero" },
  Project: { fr: "Projet", de: "Projekt", es: "Proyecto" },
  "Workload (h)": { fr: "Charge (h)", de: "Auslastung (h)", es: "Carga (h)" },
  "Task count": {
    fr: "Nombre de tâches",
    de: "Anzahl Aufgaben",
    es: "Número de tareas",
  },
  Suppliers: { fr: "Fournisseurs", de: "Lieferanten", es: "Proveedores" },
  "Lead time (days)": {
    fr: "Délai (jours)",
    de: "Lieferzeit (Tage)",
    es: "Plazo (días)",
  },
  Products: { fr: "Produits", de: "Produkte", es: "Productos" },
  Product: { fr: "Produit", de: "Produkt", es: "Producto" },
  SKU: { fr: "Référence", de: "Artikelnummer", es: "Referencia" },
  Stock: { fr: "Stock", de: "Bestand", es: "Existencias" },
  "Reorder point": {
    fr: "Seuil de commande",
    de: "Meldebestand",
    es: "Punto de pedido",
  },
  "Unit price": {
    fr: "Prix unitaire",
    de: "Stückpreis",
    es: "Precio unitario",
  },
  Reorder: { fr: "À commander", de: "Nachbestellen", es: "Reponer" },
  "Stock value": {
    fr: "Valeur du stock",
    de: "Bestandswert",
    es: "Valor de existencias",
  },
  Supplier: { fr: "Fournisseur", de: "Lieferant", es: "Proveedor" },
  Tickets: { fr: "Tickets", de: "Tickets", es: "Incidencias" },
  Description: { fr: "Description", de: "Beschreibung", es: "Descripción" },
  Severity: { fr: "Gravité", de: "Schweregrad", es: "Gravedad" },
  Assignee: { fr: "Responsable", de: "Zuständige Person", es: "Responsable" },
  "Reported on": { fr: "Signalé le", de: "Gemeldet am", es: "Notificado el" },
  "No.": { fr: "N°", de: "Nr.", es: "N.º" },
  "By status": { fr: "Par statut", de: "Nach Status", es: "Por estado" },
  "Report an issue": {
    fr: "Signaler un problème",
    de: "Problem melden",
    es: "Informar de un problema",
  },
  Sessions: { fr: "Sessions", de: "Sitzungen", es: "Sesiones" },
  Format: { fr: "Format", de: "Format", es: "Formato" },
  Calendar: { fr: "Calendrier", de: "Kalender", es: "Calendario" },
  Venues: { fr: "Lieux", de: "Veranstaltungsorte", es: "Lugares" },
  Venue: { fr: "Lieu", de: "Veranstaltungsort", es: "Lugar" },
  Capacity: { fr: "Capacité", de: "Kapazität", es: "Aforo" },
  Attendees: { fr: "Participants", de: "Teilnehmende", es: "Asistentes" },
  Ticket: { fr: "Billet", de: "Ticket", es: "Entrada" },
  Register: { fr: "S’inscrire", de: "Anmelden", es: "Inscribirse" },
  "Attendee count": {
    fr: "Nombre de participants",
    de: "Anzahl Teilnehmende",
    es: "Número de asistentes",
  },
  Positions: { fr: "Postes", de: "Stellen", es: "Puestos" },
  Position: { fr: "Poste", de: "Stelle", es: "Puesto" },
  Team: { fr: "Équipe", de: "Team", es: "Equipo" },
  Open: { fr: "Ouvert", de: "Offen", es: "Abierto" },
  Candidates: { fr: "Candidats", de: "Bewerber", es: "Candidatos" },
  "Applied on": {
    fr: "Candidature le",
    de: "Beworben am",
    es: "Candidatura el",
  },
  "Candidate count": {
    fr: "Nombre de candidats",
    de: "Anzahl Bewerber",
    es: "Número de candidatos",
  },
};

const VALUES: Words = {
  Industry: { fr: "Industrie", de: "Industrie", es: "Industria" },
  Services: { fr: "Services", de: "Dienstleistungen", es: "Servicios" },
  Public: { fr: "Public", de: "Öffentlich", es: "Público" },
  Retail: { fr: "Commerce", de: "Einzelhandel", es: "Comercio" },
  "City of Sète": {
    fr: "Ville de Sète",
    de: "Stadt Sète",
    es: "Ciudad de Sète",
  },
  Purchasing: { fr: "Achats", de: "Einkauf", es: "Compras" },
  Executive: { fr: "Direction", de: "Geschäftsleitung", es: "Dirección" },
  Prospect: { fr: "Prospect", de: "Interessent", es: "Prospecto" },
  Qualified: { fr: "Qualifié", de: "Qualifiziert", es: "Cualificado" },
  Proposal: { fr: "Proposition", de: "Angebot", es: "Propuesta" },
  Won: { fr: "Gagné", de: "Gewonnen", es: "Ganado" },
  Lost: { fr: "Perdu", de: "Verloren", es: "Perdido" },
  "Production line": {
    fr: "Ligne de production",
    de: "Produktionslinie",
    es: "Línea de producción",
  },
  "Annual audit": {
    fr: "Audit annuel",
    de: "Jahresprüfung",
    es: "Auditoría anual",
  },
  "Citizen portal": {
    fr: "Portail citoyen",
    de: "Bürgerportal",
    es: "Portal ciudadano",
  },
  "Not started": {
    fr: "Pas commencé",
    de: "Nicht begonnen",
    es: "Sin empezar",
  },
  "In progress": { fr: "En cours", de: "In Arbeit", es: "En curso" },
  Completed: { fr: "Terminé", de: "Abgeschlossen", es: "Terminado" },
  "Website redesign": {
    fr: "Refonte du site web",
    de: "Neugestaltung der Webseite",
    es: "Rediseño del sitio web",
  },
  "Data migration": {
    fr: "Migration des données",
    de: "Datenmigration",
    es: "Migración de datos",
  },
  "To do": { fr: "À faire", de: "Zu erledigen", es: "Por hacer" },
  "In review": { fr: "En revue", de: "In Prüfung", es: "En revisión" },
  Done: { fr: "Fait", de: "Erledigt", es: "Hecho" },
  Mockups: { fr: "Maquettes", de: "Entwürfe", es: "Maquetas" },
  Integration: { fr: "Intégration", de: "Integration", es: "Integración" },
  "Acceptance testing": {
    fr: "Recette",
    de: "Abnahme",
    es: "Pruebas de aceptación",
  },
  "Central Office Supply": {
    fr: "Papeterie centrale",
    de: "Bürobedarf Zentral",
    es: "Papelería central",
  },
  "A4 paper ream": {
    fr: "Ramette de papier A4",
    de: "Paket A4-Papier",
    es: "Paquete de papel A4",
  },
  "Blue pens": {
    fr: "Stylos bleus",
    de: "Blaue Stifte",
    es: "Bolígrafos azules",
  },
  Minor: { fr: "Mineure", de: "Gering", es: "Leve" },
  Major: { fr: "Majeure", de: "Erheblich", es: "Grave" },
  Critical: { fr: "Critique", de: "Kritisch", es: "Crítica" },
  New: { fr: "Nouveau", de: "Neu", es: "Nuevo" },
  Investigating: { fr: "En analyse", de: "In Analyse", es: "En análisis" },
  Fixed: { fr: "Corrigé", de: "Behoben", es: "Corregido" },
  Closed: { fr: "Fermé", de: "Geschlossen", es: "Cerrado" },
  "CSV export is empty": {
    fr: "L’export CSV est vide",
    de: "Der CSV-Export ist leer",
    es: "La exportación CSV está vacía",
  },
  "Typo on the home page": {
    fr: "Coquille sur la page d’accueil",
    de: "Tippfehler auf der Startseite",
    es: "Errata en la página de inicio",
  },
  Talk: { fr: "Conférence", de: "Vortrag", es: "Charla" },
  Workshop: { fr: "Atelier", de: "Workshop", es: "Taller" },
  Panel: { fr: "Table ronde", de: "Podium", es: "Mesa redonda" },
  "Opening keynote": {
    fr: "Conférence d’ouverture",
    de: "Eröffnungsvortrag",
    es: "Conferencia de apertura",
  },
  "Hands-on lab": {
    fr: "Atelier pratique",
    de: "Praxisworkshop",
    es: "Taller práctico",
  },
  "Closing panel": {
    fr: "Table ronde de clôture",
    de: "Abschlussdiskussion",
    es: "Mesa redonda de clausura",
  },
  "Main hall": { fr: "Grande salle", de: "Großer Saal", es: "Sala principal" },
  "Workshop room": {
    fr: "Salle d’atelier",
    de: "Workshopraum",
    es: "Sala de taller",
  },
  Standard: { fr: "Standard", de: "Standard", es: "Estándar" },
  Student: { fr: "Étudiant", de: "Studierende", es: "Estudiante" },
  Speaker: { fr: "Intervenant", de: "Vortragende", es: "Ponente" },
  Product: { fr: "Produit", de: "Produkt", es: "Producto" },
  Engineering: { fr: "Ingénierie", de: "Entwicklung", es: "Ingeniería" },
  Operations: { fr: "Opérations", de: "Betrieb", es: "Operaciones" },
  "Product designer": {
    fr: "Designer produit",
    de: "Produktdesigner",
    es: "Diseñador de producto",
  },
  "Backend engineer": {
    fr: "Développeur backend",
    de: "Backend-Entwickler",
    es: "Ingeniero de backend",
  },
  Applied: {
    fr: "Candidature reçue",
    de: "Eingegangen",
    es: "Candidatura recibida",
  },
  Screening: { fr: "Présélection", de: "Vorauswahl", es: "Preselección" },
  Interview: { fr: "Entretien", de: "Gespräch", es: "Entrevista" },
  Offer: { fr: "Offre", de: "Angebot", es: "Oferta" },
  Hired: { fr: "Embauché", de: "Eingestellt", es: "Contratado" },
  Declined: { fr: "Refusé", de: "Abgelehnt", es: "Rechazado" },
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
  const label = (text: string) => LABELS[text]?.[locale] ?? text;
  const value = (text: string) => VALUES[text]?.[locale] ?? text;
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
