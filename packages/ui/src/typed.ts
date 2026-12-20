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
 * What a dialog's fields held when the person came to each: what they hold
 * now says whether something was typed there and not sent. Text taken back,
 * or emptied by a form that was sent, leaves nothing to lose.
 */
export class TypedText {
  private readonly met = new Map<TypedField, string>();

  /** A field the person comes to, before they change it. */
  meet(field: TypedField): void {
    if (!this.met.has(field)) this.met.set(field, field.value);
  }

  /** A field saved as it is: what it holds now is what it held. */
  settle(field: TypedField): void {
    if (this.met.has(field)) this.met.set(field, field.value);
  }

  /** Whether a field still there holds other text than it did. */
  held(): boolean {
    for (const [field, before] of this.met) {
      if (!field.isConnected) this.met.delete(field);
      else if (field.value !== before) return true;
    }
    return false;
  }
}
