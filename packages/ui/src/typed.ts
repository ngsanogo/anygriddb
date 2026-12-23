/** A field that holds typed text, as a page's inputs and text areas do. */
export type TypedField = {
  value: string;
  isConnected: boolean;
};

/** What a person types in: not a box to tick, a file, or a password. */
const TYPED = new Set([
  "text",
  "textarea",
  "email",
  "url",
  "tel",
  "number",
  "date",
  "time",
  "datetime-local",
]);

/** Whether a field's text is work that closing its dialog would lose. */
export function isTypedField(type: string, searches: boolean): boolean {
  return TYPED.has(type) && !searches;
}

/**
 * What a dialog holds that closing it would lose. Its text fields are
 * watched: what each held when the person came to it, beside what it holds
 * now, says whether something was typed there and not sent. Text taken
 * back, or emptied by a form that was sent, leaves nothing to lose. What no
 * text field shows, choices or a formula, its content says it holds.
 */
export class DialogWork {
  private readonly met = new Map<TypedField, string>();
  private readonly drafts = new Set<symbol>();

  /** Something is composed and not sent, until the function given is called. */
  hold(): () => void {
    const draft = Symbol("draft");
    this.drafts.add(draft);
    return () => {
      this.drafts.delete(draft);
    };
  }

  /** A field the person comes to, before they change it. */
  meet(field: TypedField): void {
    if (!this.met.has(field)) this.met.set(field, field.value);
  }

  /** A field saved as it is: what it holds now is what it held. */
  settle(field: TypedField): void {
    if (this.met.has(field)) this.met.set(field, field.value);
  }

  /** Whether a draft is held, or a field still there holds other text. */
  held(): boolean {
    if (this.drafts.size > 0) return true;
    for (const [field, before] of this.met) {
      if (!field.isConnected) this.met.delete(field);
      else if (field.value !== before) return true;
    }
    return false;
  }
}
