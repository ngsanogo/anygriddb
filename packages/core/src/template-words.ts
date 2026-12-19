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
  Companies: {
    fr: "Entreprises",
    de: "Unternehmen",
    es: "Empresas",
    pt: "Empresas",
  },
  Name: { fr: "Nom", de: "Name", es: "Nombre", pt: "Nome" },
  Industry: { fr: "Secteur", de: "Branche", es: "Sector", pt: "Setor" },
  Website: { fr: "Site web", de: "Webseite", es: "Sitio web", pt: "Sítio web" },
  City: { fr: "Ville", de: "Stadt", es: "Ciudad", pt: "Cidade" },
  Contacts: {
    fr: "Contacts",
    de: "Kontakte",
    es: "Contactos",
    pt: "Contactos",
  },
  Email: { fr: "Email", de: "E-Mail", es: "Correo", pt: "E-mail" },
  Phone: { fr: "Téléphone", de: "Telefon", es: "Teléfono", pt: "Telefone" },
  Role: { fr: "Rôle", de: "Rolle", es: "Rol", pt: "Função" },
  Deals: { fr: "Affaires", de: "Abschlüsse", es: "Negocios", pt: "Negócios" },
  Title: { fr: "Titre", de: "Titel", es: "Título", pt: "Título" },
  Amount: { fr: "Montant", de: "Betrag", es: "Importe", pt: "Montante" },
  Stage: { fr: "Étape", de: "Phase", es: "Etapa", pt: "Etapa" },
  "Expected close": {
    fr: "Clôture prévue",
    de: "Voraussichtlicher Abschluss",
    es: "Cierre previsto",
    pt: "Fecho previsto",
  },
  Probability: {
    fr: "Probabilité",
    de: "Wahrscheinlichkeit",
    es: "Probabilidad",
    pt: "Probabilidade",
  },
  "Weighted amount": {
    fr: "Montant pondéré",
    de: "Gewichteter Betrag",
    es: "Importe ponderado",
    pt: "Montante ponderado",
  },
  Pipeline: { fr: "Pipeline", de: "Pipeline", es: "Embudo", pt: "Funil" },
  "Due dates": {
    fr: "Échéances",
    de: "Fälligkeiten",
    es: "Vencimientos",
    pt: "Prazos",
  },
  Company: {
    fr: "Entreprise",
    de: "Unternehmen",
    es: "Empresa",
    pt: "Empresa",
  },
  "Total amount": {
    fr: "Montant total",
    de: "Gesamtbetrag",
    es: "Importe total",
    pt: "Montante total",
  },
  Projects: { fr: "Projets", de: "Projekte", es: "Proyectos", pt: "Projetos" },
  Start: { fr: "Début", de: "Beginn", es: "Inicio", pt: "Início" },
  End: { fr: "Fin", de: "Ende", es: "Fin", pt: "Fim" },
  Status: { fr: "Statut", de: "Status", es: "Estado", pt: "Estado" },
  Timeline: {
    fr: "Chronologie",
    de: "Zeitachse",
    es: "Cronología",
    pt: "Cronologia",
  },
  Tasks: { fr: "Tâches", de: "Aufgaben", es: "Tareas", pt: "Tarefas" },
  Task: { fr: "Tâche", de: "Aufgabe", es: "Tarea", pt: "Tarefa" },
  "Due date": {
    fr: "Échéance",
    de: "Fälligkeit",
    es: "Fecha límite",
    pt: "Data limite",
  },
  "Estimate (h)": {
    fr: "Estimation (h)",
    de: "Schätzung (h)",
    es: "Estimación (h)",
    pt: "Estimativa (h)",
  },
  Priority: {
    fr: "Priorité",
    de: "Priorität",
    es: "Prioridad",
    pt: "Prioridade",
  },
  Board: { fr: "Tableau", de: "Tafel", es: "Tablero", pt: "Quadro" },
  Project: { fr: "Projet", de: "Projekt", es: "Proyecto", pt: "Projeto" },
  "Workload (h)": {
    fr: "Charge (h)",
    de: "Auslastung (h)",
    es: "Carga (h)",
    pt: "Carga (h)",
  },
  "Task count": {
    fr: "Nombre de tâches",
    de: "Anzahl Aufgaben",
    es: "Número de tareas",
    pt: "Número de tarefas",
  },
  Suppliers: {
    fr: "Fournisseurs",
    de: "Lieferanten",
    es: "Proveedores",
    pt: "Fornecedores",
  },
  "Lead time (days)": {
    fr: "Délai (jours)",
    de: "Lieferzeit (Tage)",
    es: "Plazo (días)",
    pt: "Prazo (dias)",
  },
  Products: { fr: "Produits", de: "Produkte", es: "Productos", pt: "Produtos" },
  Product: { fr: "Produit", de: "Produkt", es: "Producto", pt: "Produto" },
  SKU: {
    fr: "Référence",
    de: "Artikelnummer",
    es: "Referencia",
    pt: "Referência",
  },
  Stock: { fr: "Stock", de: "Bestand", es: "Existencias", pt: "Existências" },
  "Reorder point": {
    fr: "Seuil de commande",
    de: "Meldebestand",
    es: "Punto de pedido",
    pt: "Ponto de encomenda",
  },
  "Unit price": {
    fr: "Prix unitaire",
    de: "Stückpreis",
    es: "Precio unitario",
    pt: "Preço unitário",
  },
  Reorder: {
    fr: "À commander",
    de: "Nachbestellen",
    es: "Reponer",
    pt: "Encomendar",
  },
  "Stock value": {
    fr: "Valeur du stock",
    de: "Bestandswert",
    es: "Valor de existencias",
    pt: "Valor das existências",
  },
  Supplier: {
    fr: "Fournisseur",
    de: "Lieferant",
    es: "Proveedor",
    pt: "Fornecedor",
  },
  Tickets: {
    fr: "Tickets",
    de: "Tickets",
    es: "Incidencias",
    pt: "Ocorrências",
  },
  Description: {
    fr: "Description",
    de: "Beschreibung",
    es: "Descripción",
    pt: "Descrição",
  },
  Severity: {
    fr: "Gravité",
    de: "Schweregrad",
    es: "Gravedad",
    pt: "Gravidade",
  },
  Assignee: {
    fr: "Responsable",
    de: "Zuständige Person",
    es: "Responsable",
    pt: "Responsável",
  },
  "Reported on": {
    fr: "Signalé le",
    de: "Gemeldet am",
    es: "Notificado el",
    pt: "Comunicado em",
  },
  "No.": { fr: "N°", de: "Nr.", es: "N.º", pt: "N.º" },
  "By status": {
    fr: "Par statut",
    de: "Nach Status",
    es: "Por estado",
    pt: "Por estado",
  },
  "Report an issue": {
    fr: "Signaler un problème",
    de: "Problem melden",
    es: "Informar de un problema",
    pt: "Comunicar um problema",
  },
  Sessions: { fr: "Sessions", de: "Sitzungen", es: "Sesiones", pt: "Sessões" },
  Format: { fr: "Format", de: "Format", es: "Formato", pt: "Formato" },
  Calendar: {
    fr: "Calendrier",
    de: "Kalender",
    es: "Calendario",
    pt: "Calendário",
  },
  Venues: {
    fr: "Lieux",
    de: "Veranstaltungsorte",
    es: "Lugares",
    pt: "Locais",
  },
  Venue: { fr: "Lieu", de: "Veranstaltungsort", es: "Lugar", pt: "Local" },
  Capacity: { fr: "Capacité", de: "Kapazität", es: "Aforo", pt: "Capacidade" },
  Attendees: {
    fr: "Participants",
    de: "Teilnehmende",
    es: "Asistentes",
    pt: "Participantes",
  },
  Ticket: { fr: "Billet", de: "Ticket", es: "Entrada", pt: "Bilhete" },
  Register: {
    fr: "S’inscrire",
    de: "Anmelden",
    es: "Inscribirse",
    pt: "Inscrever-se",
  },
  "Attendee count": {
    fr: "Nombre de participants",
    de: "Anzahl Teilnehmende",
    es: "Número de asistentes",
    pt: "Número de participantes",
  },
  Positions: { fr: "Postes", de: "Stellen", es: "Puestos", pt: "Cargos" },
  Position: { fr: "Poste", de: "Stelle", es: "Puesto", pt: "Cargo" },
  Team: { fr: "Équipe", de: "Team", es: "Equipo", pt: "Equipa" },
  Open: { fr: "Ouvert", de: "Offen", es: "Abierto", pt: "Aberto" },
  Candidates: {
    fr: "Candidats",
    de: "Bewerber",
    es: "Candidatos",
    pt: "Candidatos",
  },
  "Applied on": {
    fr: "Candidature le",
    de: "Beworben am",
    es: "Candidatura el",
    pt: "Candidatura em",
  },
  "Candidate count": {
    fr: "Nombre de candidats",
    de: "Anzahl Bewerber",
    es: "Número de candidatos",
    pt: "Número de candidatos",
  },
};

const VALUES: Words = {
  Industry: {
    fr: "Industrie",
    de: "Industrie",
    es: "Industria",
    pt: "Indústria",
  },
  Services: {
    fr: "Services",
    de: "Dienstleistungen",
    es: "Servicios",
    pt: "Serviços",
  },
  Public: { fr: "Public", de: "Öffentlich", es: "Público", pt: "Público" },
  Retail: {
    fr: "Commerce",
    de: "Einzelhandel",
    es: "Comercio",
    pt: "Comércio",
  },
  "City of Sète": {
    fr: "Ville de Sète",
    de: "Stadt Sète",
    es: "Ciudad de Sète",
    pt: "Cidade de Sète",
  },
  Purchasing: { fr: "Achats", de: "Einkauf", es: "Compras", pt: "Compras" },
  Executive: {
    fr: "Direction",
    de: "Geschäftsleitung",
    es: "Dirección",
    pt: "Direção",
  },
  Prospect: {
    fr: "Prospect",
    de: "Interessent",
    es: "Prospecto",
    pt: "Potencial cliente",
  },
  Qualified: {
    fr: "Qualifié",
    de: "Qualifiziert",
    es: "Cualificado",
    pt: "Qualificado",
  },
  Proposal: {
    fr: "Proposition",
    de: "Angebot",
    es: "Propuesta",
    pt: "Proposta",
  },
  Won: { fr: "Gagné", de: "Gewonnen", es: "Ganado", pt: "Ganho" },
  Lost: { fr: "Perdu", de: "Verloren", es: "Perdido", pt: "Perdido" },
  "Production line": {
    fr: "Ligne de production",
    de: "Produktionslinie",
    es: "Línea de producción",
    pt: "Linha de produção",
  },
  "Annual audit": {
    fr: "Audit annuel",
    de: "Jahresprüfung",
    es: "Auditoría anual",
    pt: "Auditoria anual",
  },
  "Citizen portal": {
    fr: "Portail citoyen",
    de: "Bürgerportal",
    es: "Portal ciudadano",
    pt: "Portal do cidadão",
  },
  "Not started": {
    fr: "Pas commencé",
    de: "Nicht begonnen",
    es: "Sin empezar",
    pt: "Por começar",
  },
  "In progress": {
    fr: "En cours",
    de: "In Arbeit",
    es: "En curso",
    pt: "Em curso",
  },
  Completed: {
    fr: "Terminé",
    de: "Abgeschlossen",
    es: "Terminado",
    pt: "Concluído",
  },
  "Website redesign": {
    fr: "Refonte du site web",
    de: "Neugestaltung der Webseite",
    es: "Rediseño del sitio web",
    pt: "Redesenho do sítio web",
  },
  "Data migration": {
    fr: "Migration des données",
    de: "Datenmigration",
    es: "Migración de datos",
    pt: "Migração de dados",
  },
  "To do": {
    fr: "À faire",
    de: "Zu erledigen",
    es: "Por hacer",
    pt: "Por fazer",
  },
  "In review": {
    fr: "En revue",
    de: "In Prüfung",
    es: "En revisión",
    pt: "Em revisão",
  },
  Done: { fr: "Fait", de: "Erledigt", es: "Hecho", pt: "Feito" },
  Mockups: { fr: "Maquettes", de: "Entwürfe", es: "Maquetas", pt: "Maquetas" },
  Integration: {
    fr: "Intégration",
    de: "Integration",
    es: "Integración",
    pt: "Integração",
  },
  "Acceptance testing": {
    fr: "Recette",
    de: "Abnahme",
    es: "Pruebas de aceptación",
    pt: "Testes de aceitação",
  },
  "Central Office Supply": {
    fr: "Papeterie centrale",
    de: "Bürobedarf Zentral",
    es: "Papelería central",
    pt: "Papelaria central",
  },
  "A4 paper ream": {
    fr: "Ramette de papier A4",
    de: "Paket A4-Papier",
    es: "Paquete de papel A4",
    pt: "Resma de papel A4",
  },
  "Blue pens": {
    fr: "Stylos bleus",
    de: "Blaue Stifte",
    es: "Bolígrafos azules",
    pt: "Canetas azuis",
  },
  Minor: { fr: "Mineure", de: "Gering", es: "Leve", pt: "Ligeira" },
  Major: { fr: "Majeure", de: "Erheblich", es: "Grave", pt: "Grave" },
  Critical: { fr: "Critique", de: "Kritisch", es: "Crítica", pt: "Crítica" },
  New: { fr: "Nouveau", de: "Neu", es: "Nuevo", pt: "Novo" },
  Investigating: {
    fr: "En analyse",
    de: "In Analyse",
    es: "En análisis",
    pt: "Em análise",
  },
  Fixed: { fr: "Corrigé", de: "Behoben", es: "Corregido", pt: "Corrigido" },
  Closed: { fr: "Fermé", de: "Geschlossen", es: "Cerrado", pt: "Fechado" },
  "CSV export is empty": {
    fr: "L’export CSV est vide",
    de: "Der CSV-Export ist leer",
    es: "La exportación CSV está vacía",
    pt: "A exportação CSV está vazia",
  },
  "Typo on the home page": {
    fr: "Coquille sur la page d’accueil",
    de: "Tippfehler auf der Startseite",
    es: "Errata en la página de inicio",
    pt: "Gralha na página inicial",
  },
  Talk: { fr: "Conférence", de: "Vortrag", es: "Charla", pt: "Palestra" },
  Workshop: { fr: "Atelier", de: "Workshop", es: "Taller", pt: "Oficina" },
  Panel: {
    fr: "Table ronde",
    de: "Podium",
    es: "Mesa redonda",
    pt: "Mesa-redonda",
  },
  "Opening keynote": {
    fr: "Conférence d’ouverture",
    de: "Eröffnungsvortrag",
    es: "Conferencia de apertura",
    pt: "Conferência de abertura",
  },
  "Hands-on lab": {
    fr: "Atelier pratique",
    de: "Praxisworkshop",
    es: "Taller práctico",
    pt: "Oficina prática",
  },
  "Closing panel": {
    fr: "Table ronde de clôture",
    de: "Abschlussdiskussion",
    es: "Mesa redonda de clausura",
    pt: "Mesa-redonda de encerramento",
  },
  "Main hall": {
    fr: "Grande salle",
    de: "Großer Saal",
    es: "Sala principal",
    pt: "Sala principal",
  },
  "Workshop room": {
    fr: "Salle d’atelier",
    de: "Workshopraum",
    es: "Sala de taller",
    pt: "Sala de oficina",
  },
  Standard: { fr: "Standard", de: "Standard", es: "Estándar", pt: "Padrão" },
  Student: {
    fr: "Étudiant",
    de: "Studierende",
    es: "Estudiante",
    pt: "Estudante",
  },
  Speaker: {
    fr: "Intervenant",
    de: "Vortragende",
    es: "Ponente",
    pt: "Orador",
  },
  Product: { fr: "Produit", de: "Produkt", es: "Producto", pt: "Produto" },
  Engineering: {
    fr: "Ingénierie",
    de: "Entwicklung",
    es: "Ingeniería",
    pt: "Engenharia",
  },
  Operations: {
    fr: "Opérations",
    de: "Betrieb",
    es: "Operaciones",
    pt: "Operações",
  },
  "Product designer": {
    fr: "Designer produit",
    de: "Produktdesigner",
    es: "Diseñador de producto",
    pt: "Designer de produto",
  },
  "Backend engineer": {
    fr: "Développeur backend",
    de: "Backend-Entwickler",
    es: "Ingeniero de backend",
    pt: "Engenheiro de backend",
  },
  Applied: {
    fr: "Candidature reçue",
    de: "Eingegangen",
    es: "Candidatura recibida",
    pt: "Candidatura recebida",
  },
  Screening: {
    fr: "Présélection",
    de: "Vorauswahl",
    es: "Preselección",
    pt: "Pré-seleção",
  },
  Interview: {
    fr: "Entretien",
    de: "Gespräch",
    es: "Entrevista",
    pt: "Entrevista",
  },
  Offer: { fr: "Offre", de: "Angebot", es: "Oferta", pt: "Oferta" },
  Hired: {
    fr: "Embauché",
    de: "Eingestellt",
    es: "Contratado",
    pt: "Contratado",
  },
  Declined: { fr: "Refusé", de: "Abgelehnt", es: "Rechazado", pt: "Recusado" },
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
