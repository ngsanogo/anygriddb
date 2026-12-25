import { Button, Input, Label } from "@tableurdb/ui";
import { Copy } from "lucide-react";
import { useCopy } from "../../lib/clipboard";

/**
 * A value made here to be typed elsewhere, an address or an identifier:
 * read-only, selected whole when it takes the keyboard, and copied by its
 * button.
 */
export function CopyField({
  id,
  label,
  value,
  copyLabel,
  copied,
  help,
}: {
  id: string;
  label: string;
  value: string;
  /** What the button does, by name: "Copy the client id". */
  copyLabel: string;
  /** What is said once it is copied. */
  copied: string;
  /** What the value is for, when its name does not say it. */
  help?: string;
}) {
  const copy = useCopy();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          aria-describedby={help ? `${id}-help` : undefined}
          onFocus={(event) => event.target.select()}
        />
        <Button
          type="button"
          reads
          size="icon"
          variant="outline"
          aria-label={copyLabel}
          onClick={() => copy(value, copied)}
        >
          <Copy className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      {help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
    </div>
  );
}
