import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FormSelectOption = string | { value: string; label: string };

/** Themed dropdown that still submits through plain FormData. */
export function FormSelect({
  label,
  name,
  options,
  defaultValue = "",
  placeholder = "Select",
  required,
  id,
}: {
  label?: string;
  name: string;
  options: readonly FormSelectOption[];
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  id?: string;
}) {
  const fieldId = id ?? `select-${name}`;
  return (
    <div className="space-y-1.5">
      {label && <Label htmlFor={fieldId}>{label}</Label>}
      <Select
        name={name}
        {...(defaultValue ? { defaultValue } : {})}
        {...(required ? { required: true } : {})}
      >
        <SelectTrigger
          id={fieldId}
          className="h-9 w-full rounded-md border-input bg-input/40 backdrop-blur transition-colors hover:bg-input/60 focus:ring-2 focus:ring-ring/60"
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="glass scrollbar-slim border-border/60 backdrop-blur-xl">
          {options.map((option) => {
            const value = typeof option === "string" ? option : option.value;
            const text = typeof option === "string" ? option : option.label;
            return (
              <SelectItem
                key={value}
                value={value}
                className="cursor-pointer transition-colors focus:bg-select-highlight focus:text-select-highlight-foreground data-[state=checked]:text-select-highlight-foreground"
              >
                {text}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
