import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Kudos } from "@/lib/stores/workspace-types";

/**
 * The kudos "From" field: read-only for the owner (and squad guests), whose
 * identity comes from their session, but an editable "Your name" input for a
 * signed-out visitor, who has no identity to show.
 */

vi.mock("@/lib/kudos/llm/sentiment", () => ({
  analyseSentiment: vi.fn(async () => null),
}));

import { KudosForm, type RecipientOption } from "@/app/(tools)/kudos/components/kudos-form";
import { KudosCard } from "@/app/(tools)/kudos/components/kudos-card";

const recipients: RecipientOption[] = [{ id: "team:1", displayName: "Sam", source: "team" }];

function VisitorForm({ onSubmit }: { onSubmit: (k: Kudos) => void }) {
  const [name, setName] = useState("");
  return (
    <KudosForm
      defaultFromName={name}
      fromPlaceholder="Your name"
      onFromNameChange={setName}
      recipients={recipients}
      onSubmit={onSubmit}
      onDownload={() => {}}
    />
  );
}

describe("KudosForm sender field", () => {
  it("is read-only when the parent supplies the identity", () => {
    render(
      <KudosForm
        defaultFromName="Owner Name"
        recipients={recipients}
        onSubmit={() => {}}
        onDownload={() => {}}
      />
    );
    const from = screen.getByDisplayValue("Owner Name");
    expect(from).toHaveAttribute("readonly");
    expect(screen.queryByPlaceholderText("Your name")).toBeNull();
  });

  it("lets a visitor type their name, which signs the kudos", async () => {
    const onSubmit = vi.fn();
    render(<VisitorForm onSubmit={onSubmit} />);

    const from = screen.getByLabelText("From");
    expect(from).not.toHaveAttribute("readonly");
    expect(from).toHaveAttribute("placeholder", "Your name");
    expect(from).toHaveAttribute("maxLength", "48");

    fireEvent.change(from, { target: { value: "Ada" } });
    expect(from).toHaveValue("Ada");

    // Nobody is picked on the sender's behalf: the visitor picks Sam.
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "team:1" } });
    fireEvent.change(screen.getByLabelText("Thank you for"), { target: { value: "Thanks!" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /send kudos/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /send kudos/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ fromName: "Ada", toName: "Sam" });
  });
});

describe("KudosForm for a visitor", () => {
  it("fills the plain To box when a hint picks someone", () => {
    const { rerender } = render(
      <KudosForm
        defaultFromName="Ada"
        recipients={recipients}
        plainRecipient
        delivery="link"
        onSubmit={() => {}}
        onDownload={() => {}}
      />
    );
    expect(screen.getByLabelText("To")).toHaveValue("");
    rerender(
      <KudosForm
        defaultFromName="Ada"
        recipients={recipients}
        plainRecipient
        delivery="link"
        forcedRecipient={{ id: "team:1", token: 1 }}
        onSubmit={() => {}}
        onDownload={() => {}}
      />
    );
    expect(screen.getByLabelText("To")).toHaveValue("Sam");
    expect(screen.getByLabelText("Thank you for")).toHaveFocus();
  });

  it("makes the whole Keep a copy row a 44 px target on touch screens", () => {
    // The checkbox itself is 16 px; its label is the target (mobile audit #28).
    render(
      <KudosForm
        defaultFromName="Ada"
        recipients={recipients}
        plainRecipient
        delivery="link"
        onSubmit={() => {}}
        onDownload={() => {}}
      />
    );
    const checkbox = screen.getByRole("checkbox", { name: "Keep a copy in this browser" });
    const label = checkbox.closest("label");
    expect(label).not.toBeNull();
    expect(label!.className.split(/\s+/)).toContain("pointer-coarse:min-h-11");
    fireEvent.click(label!);
    expect(checkbox).toBeChecked();
  });

  // T052: "on this device" said nothing of where the copy lives, and nothing
  // said the person who gets the link can keep the card whatever you keep.
  it("names where a kept copy lives, and that whoever gets the link can keep the card", () => {
    render(
      <KudosForm
        defaultFromName="Ada"
        recipients={recipients}
        plainRecipient
        delivery="link"
        onSubmit={() => {}}
        onDownload={() => {}}
      />
    );
    expect(screen.getByRole("checkbox", { name: "Keep a copy in this browser" })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Keep a copy on this device" })).toBeNull();
    expect(
      screen.getByText(
        "Send gives you a link and a card image to pass on. The card travels in the link itself, so nothing is saved anywhere unless you keep a copy here. Whoever gets the link can keep the card, whether or not you do."
      )
    ).toBeInTheDocument();
  });
});

describe("KudosCard", () => {
  it("labels a kudos Thank you for, but not a reply thanking the sender back", () => {
    const card = {
      id: "kud_1",
      theme: "open-thank-you" as const,
      toName: "Sam",
      fromName: "Ada",
      message: "the review",
      sentAt: "2026-11-06T10:00:00.000Z",
    };
    const { rerender } = render(<KudosCard kudos={card} excludeInteractive />);
    expect(screen.getByText("Thank you for:")).toBeInTheDocument();
    rerender(<KudosCard kudos={{ ...card, replyTo: "kud_0" }} excludeInteractive />);
    expect(screen.queryByText("Thank you for:")).toBeNull();
  });
});
