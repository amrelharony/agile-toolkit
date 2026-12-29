"use client";

/**
 * Starting a community: its name, whether it's a community, a guild or a
 * chapter, and a short brief Amr can draft the charter from. It starts as
 * "Getting started", with an empty charter.
 */

import { Plus } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { KIND_LABELS, validateCommunity, type CommunityValues } from "@/lib/community/model";
import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_KINDS,
  TOOL_TEXT_MAX,
  type CommunityKind,
} from "@/lib/stores/workspace-types";
import { SelectField } from "./fields";

interface StartDraft {
  name: string;
  kind: CommunityKind;
  brief: string;
}

const EMPTY: StartDraft = { name: "", kind: "community", brief: "" };

const KIND_OPTIONS = COMMUNITY_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }));

export function StartCommunity({
  onStart,
  onCancel,
}: {
  onStart: (values: CommunityValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<StartDraft, CommunityValues, keyof StartDraft>({
    initial: EMPTY,
    validate: validateCommunity,
    onSave: onStart,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel="Start the community"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="space-y-4 @container"
    >
      <div className="grid gap-3 @lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label="Name" error={errors.name} required className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={draft.name}
              maxLength={TOOL_TEXT_MAX.short}
              placeholder="e.g. Testing guild"
              onChange={(e) => update({ name: e.target.value })}
            />
          )}
        </Field>
        <SelectField<CommunityKind>
          label="Kind"
          value={draft.kind}
          options={KIND_OPTIONS}
          onChange={(kind) => update({ kind })}
          error={errors.kind}
        />
      </div>
      <Field
        label="Brief"
        hint="Who it's for and why now, in a sentence or two. The charter's draft starts from it."
        error={errors.brief}
      >
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            value={draft.brief}
            maxLength={COMMUNITY_BRIEF_MAX}
            onChange={(e) => update({ brief: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
