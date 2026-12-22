import type { ReactNode } from "react";
import * as Accordion from "@radix-ui/react-accordion";
import { Plus } from "lucide-react";
import { cn } from "./cn";

export interface FaqProps {
  items: { id: string; question: string; answer: ReactNode }[];
  defaultOpen?: string;
  className?: string;
}

/** Figma : FAQ / Élément FAQ (État Fermé / Ouvert). Un seul élément ouvert à la fois. */
export function Faq({ items, defaultOpen, className }: FaqProps) {
  return (
    <Accordion.Root type="single" collapsible defaultValue={defaultOpen} className={cn("flex flex-col", className)}>
      {items.map((item) => (
        <Accordion.Item key={item.id} value={item.id} className="border-b border-default">
          <Accordion.Header asChild>
            <h3>
              <Accordion.Trigger className="ct-focus group flex w-full items-center justify-between gap-16 rounded-sm py-24 text-left font-display text-heading-h5 text-primary">
                {item.question}
                <span className="flex size-32 shrink-0 items-center justify-center rounded-full border border-strong bg-surface text-primary transition-all duration-fast group-data-[state=open]:rotate-45 group-data-[state=open]:border-brand group-data-[state=open]:bg-brand group-data-[state=open]:text-on-brand" aria-hidden="true">
                  <Plus size={16} />
                </span>
              </Accordion.Trigger>
            </h3>
          </Accordion.Header>
          <Accordion.Content className="pb-24 pr-48 text-body-s text-secondary">{item.answer}</Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
