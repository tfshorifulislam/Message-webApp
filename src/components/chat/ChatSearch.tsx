"use client";

import { SearchIcon, X } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { ChatSearchProps } from "@/types/chat";
import { cn } from "@/lib/utils";

export function ChatSearch({
  value,
  onChange,
  placeholder = "Search...",
  inputRef,
  className,
}: ChatSearchProps) {
  return (
    <InputGroup
      className={cn(
        "h-10 w-full rounded-xl border-transparent bg-muted/70 transition-all duration-200 focus-within:bg-surface focus-within:shadow-sm",
        className
      )}
    >
      <InputGroupAddon>
        <SearchIcon className="size-4 text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="text-sm"
      />
      {value ? (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            size="icon-xs"
            onClick={() => onChange("")}
            aria-label="Clear search"
            className="cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}
