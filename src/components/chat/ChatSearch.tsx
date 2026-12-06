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
        "h-9 w-full rounded-full border-transparent bg-[#f0f2f5] transition-all duration-150 focus-within:bg-white focus-within:ring-1 focus-within:ring-border/80 focus-within:shadow-xs dark:bg-white/[0.06] dark:focus-within:bg-white/[0.09]",
        className
      )}
    >
      <InputGroupAddon className="pl-3">
        <SearchIcon className="size-4 text-muted-foreground/80" />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="text-[13.5px] placeholder:text-muted-foreground/75"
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
