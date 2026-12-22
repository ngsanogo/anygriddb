import { z } from "zod";
import { LOCALES } from "./locales";
import type { NameLocale } from "./made-names";
import type { BaseTemplate } from "./templates";

/**
 * What the list of templates is asked: the language its tables are named
 * in, the one a base made from a template will name them in.
 */
export const listTemplatesInputSchema = z
  .object({ locale: z.enum(LOCALES) })
  .strict();

/** The columns of the tables below: English, their source, then each language. */
const COLUMNS = ["en", "fr", "de", "es", "pt"] as const;

/**
 * The words of the base templates in each language TableurDB writes, one to
 * a line, so that its translations are read side by side. Labels name
 * tables, fields, links, views, and forms; values fill options and sample
 * rows. They are apart because one English word can be both ("Industry", a
 * field and an option).
 */
const LABELS = `
Companies | Entreprises | Unternehmen | Empresas | Empresas
Name | Nom | Name | Nombre | Nome
Industry | Secteur | Branche | Sector | Setor
Website | Site web | Webseite | Sitio web | Sítio web
City | Ville | Stadt | Ciudad | Cidade
Contacts | Contacts | Kontakte | Contactos | Contactos
Email | Email | E-Mail | Correo | E-mail
Phone | Téléphone | Telefon | Teléfono | Telefone
Role | Rôle | Rolle | Rol | Função
Deals | Affaires | Abschlüsse | Negocios | Negócios
Title | Titre | Titel | Título | Título
Amount | Montant | Betrag | Importe | Montante
Stage | Étape | Phase | Etapa | Etapa
Expected close | Clôture prévue | Voraussichtlicher Abschluss | Cierre previsto | Fecho previsto
Probability | Probabilité | Wahrscheinlichkeit | Probabilidad | Probabilidade
Weighted amount | Montant pondéré | Gewichteter Betrag | Importe ponderado | Montante ponderado
Pipeline | Pipeline | Pipeline | Embudo | Funil
Due dates | Échéances | Fälligkeiten | Vencimientos | Prazos
Company | Entreprise | Unternehmen | Empresa | Empresa
Total amount | Montant total | Gesamtbetrag | Importe total | Montante total
Projects | Projets | Projekte | Proyectos | Projetos
Start | Début | Beginn | Inicio | Início
End | Fin | Ende | Fin | Fim
Status | Statut | Status | Estado | Estado
Timeline | Chronologie | Zeitachse | Cronología | Cronologia
Tasks | Tâches | Aufgaben | Tareas | Tarefas
Task | Tâche | Aufgabe | Tarea | Tarefa
Due date | Échéance | Fälligkeit | Fecha límite | Data limite
Estimate (h) | Estimation (h) | Schätzung (h) | Estimación (h) | Estimativa (h)
Priority | Priorité | Priorität | Prioridad | Prioridade
Board | Tableau | Tafel | Tablero | Quadro
Project | Projet | Projekt | Proyecto | Projeto
Workload (h) | Charge (h) | Auslastung (h) | Carga (h) | Carga (h)
Task count | Nombre de tâches | Anzahl Aufgaben | Número de tareas | Número de tarefas
Suppliers | Fournisseurs | Lieferanten | Proveedores | Fornecedores
Lead time (days) | Délai (jours) | Lieferzeit (Tage) | Plazo (días) | Prazo (dias)
Products | Produits | Produkte | Productos | Produtos
Product | Produit | Produkt | Producto | Produto
SKU | Référence | Artikelnummer | Referencia | Referência
Stock | Stock | Bestand | Existencias | Existências
Reorder point | Seuil de commande | Meldebestand | Punto de pedido | Ponto de encomenda
Unit price | Prix unitaire | Stückpreis | Precio unitario | Preço unitário
Reorder | À commander | Nachbestellen | Reponer | Encomendar
Stock value | Valeur du stock | Bestandswert | Valor de existencias | Valor das existências
Supplier | Fournisseur | Lieferant | Proveedor | Fornecedor
Tickets | Tickets | Tickets | Incidencias | Ocorrências
Description | Description | Beschreibung | Descripción | Descrição
Severity | Gravité | Schweregrad | Gravedad | Gravidade
Assignee | Responsable | Zuständige Person | Responsable | Responsável
Reported on | Signalé le | Gemeldet am | Notificado el | Comunicado em
No. | N° | Nr. | N.º | N.º
By status | Par statut | Nach Status | Por estado | Por estado
Report an issue | Signaler un problème | Problem melden | Informar de un problema | Comunicar um problema
Sessions | Sessions | Sitzungen | Sesiones | Sessões
Format | Format | Format | Formato | Formato
Calendar | Calendrier | Kalender | Calendario | Calendário
Venues | Lieux | Veranstaltungsorte | Lugares | Locais
Venue | Lieu | Veranstaltungsort | Lugar | Local
Capacity | Capacité | Kapazität | Aforo | Capacidade
Attendees | Participants | Teilnehmende | Asistentes | Participantes
Ticket | Billet | Ticket | Entrada | Bilhete
Register | S’inscrire | Anmelden | Inscribirse | Inscrever-se
Attendee count | Nombre de participants | Anzahl Teilnehmende | Número de asistentes | Número de participantes
Positions | Postes | Stellen | Puestos | Cargos
Position | Poste | Stelle | Puesto | Cargo
Team | Équipe | Team | Equipo | Equipa
Open | Ouvert | Offen | Abierto | Aberto
Candidates | Candidats | Bewerber | Candidatos | Candidatos
Applied on | Candidature le | Beworben am | Candidatura el | Candidatura em
Candidate count | Nombre de candidats | Anzahl Bewerber | Número de candidatos | Número de candidatos
`;

const VALUES = `
Industry | Industrie | Industrie | Industria | Indústria
Services | Services | Dienstleistungen | Servicios | Serviços
Public | Public | Öffentlich | Público | Público
Retail | Commerce | Einzelhandel | Comercio | Comércio
City of Sète | Ville de Sète | Stadt Sète | Ciudad de Sète | Cidade de Sète
Purchasing | Achats | Einkauf | Compras | Compras
Executive | Direction | Geschäftsleitung | Dirección | Direção
Prospect | Prospect | Interessent | Prospecto | Potencial cliente
Qualified | Qualifié | Qualifiziert | Cualificado | Qualificado
Proposal | Proposition | Angebot | Propuesta | Proposta
Won | Gagné | Gewonnen | Ganado | Ganho
Lost | Perdu | Verloren | Perdido | Perdido
Production line | Ligne de production | Produktionslinie | Línea de producción | Linha de produção
Annual audit | Audit annuel | Jahresprüfung | Auditoría anual | Auditoria anual
Citizen portal | Portail citoyen | Bürgerportal | Portal ciudadano | Portal do cidadão
Not started | Pas commencé | Nicht begonnen | Sin empezar | Por começar
In progress | En cours | In Arbeit | En curso | Em curso
Completed | Terminé | Abgeschlossen | Terminado | Concluído
Website redesign | Refonte du site web | Neugestaltung der Webseite | Rediseño del sitio web | Redesenho do sítio web
Data migration | Migration des données | Datenmigration | Migración de datos | Migração de dados
To do | À faire | Zu erledigen | Por hacer | Por fazer
In review | En revue | In Prüfung | En revisión | Em revisão
Done | Fait | Erledigt | Hecho | Feito
Mockups | Maquettes | Entwürfe | Maquetas | Maquetas
Integration | Intégration | Integration | Integración | Integração
Acceptance testing | Recette | Abnahme | Pruebas de aceptación | Testes de aceitação
Central Office Supply | Papeterie centrale | Bürobedarf Zentral | Papelería central | Papelaria central
A4 paper ream | Ramette de papier A4 | Paket A4-Papier | Paquete de papel A4 | Resma de papel A4
Blue pens | Stylos bleus | Blaue Stifte | Bolígrafos azules | Canetas azuis
Minor | Mineure | Gering | Leve | Ligeira
Major | Majeure | Erheblich | Grave | Grave
Critical | Critique | Kritisch | Crítica | Crítica
New | Nouveau | Neu | Nuevo | Novo
Investigating | En analyse | In Analyse | En análisis | Em análise
Fixed | Corrigé | Behoben | Corregido | Corrigido
Closed | Fermé | Geschlossen | Cerrado | Fechado
CSV export is empty | L’export CSV est vide | Der CSV-Export ist leer | La exportación CSV está vacía | A exportação CSV está vazia
Typo on the home page | Coquille sur la page d’accueil | Tippfehler auf der Startseite | Errata en la página de inicio | Gralha na página inicial
Talk | Conférence | Vortrag | Charla | Palestra
Workshop | Atelier | Workshop | Taller | Oficina
Panel | Table ronde | Podium | Mesa redonda | Mesa-redonda
Opening keynote | Conférence d’ouverture | Eröffnungsvortrag | Conferencia de apertura | Conferência de abertura
Hands-on lab | Atelier pratique | Praxisworkshop | Taller práctico | Oficina prática
Closing panel | Table ronde de clôture | Abschlussdiskussion | Mesa redonda de clausura | Mesa-redonda de encerramento
Main hall | Grande salle | Großer Saal | Sala principal | Sala principal
Workshop room | Salle d’atelier | Workshopraum | Sala de taller | Sala de oficina
Standard | Standard | Standard | Estándar | Padrão
Student | Étudiant | Studierende | Estudiante | Estudante
Speaker | Intervenant | Vortragende | Ponente | Orador
Product | Produit | Produkt | Producto | Produto
Engineering | Ingénierie | Entwicklung | Ingeniería | Engenharia
Operations | Opérations | Betrieb | Operaciones | Operações
Product designer | Designer produit | Produktdesigner | Diseñador de producto | Designer de produto
Backend engineer | Développeur backend | Backend-Entwickler | Ingeniero de backend | Engenheiro de backend
Applied | Candidature reçue | Eingegangen | Candidatura recibida | Candidatura recebida
Screening | Présélection | Vorauswahl | Preselección | Pré-seleção
Interview | Entretien | Gespräch | Entrevista | Entrevista
Offer | Offre | Angebot | Oferta | Oferta
Hired | Embauché | Eingestellt | Contratado | Contratado
Declined | Refusé | Abgelehnt | Rechazado | Recusado
`;

/** A table's words in one language, by the English ones. */
function wordsIn(
  table: string,
  locale: (typeof COLUMNS)[number],
): ReadonlyMap<string, string> {
  const column = COLUMNS.indexOf(locale);
  return new Map(
    table
      .trim()
      .split("\n")
      .map((line) => {
        const cells = line.split(" | ");
        const [en] = cells;
        const word = cells[column];
        if (!en || !word || cells.length !== COLUMNS.length) {
          throw new Error(`A template's word lacks a language: ${line}`);
        }
        return [en, word] as const;
      }),
  );
}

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
  const labels = wordsIn(LABELS, locale);
  const values = wordsIn(VALUES, locale);
  const label = (text: string) => labels.get(text) ?? text;
  const value = (text: string) => values.get(text) ?? text;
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
