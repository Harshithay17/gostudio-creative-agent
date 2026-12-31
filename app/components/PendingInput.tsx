"use client";

import { useState } from "react";
import type { AnswerPayload, PendingInput as PendingInputType } from "@/lib/types";

/**
 * Renders an agent clarification question set or an approval request.
 * Submitting calls back with the exact answer shape the SDK expects.
 */
export default function PendingInput({
  pending,
  disabled,
  onAnswer,
}: {
  pending: PendingInputType;
  disabled: boolean;
  onAnswer: (pending: PendingInputType, answer: AnswerPayload) => void;
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});

  if (pending.kind === "approval") {
    return (
      <div className="pending-card">
        <p className="pending-prompt">✋ {pending.prompt}</p>
        <div className="pending-actions">
          {pending.acceptedAnswers.includes("approve") && (
            <button
              className="btn-primary"
              disabled={disabled}
              onClick={() => onAnswer(pending, { kind: "approval", decision: "approve" })}
            >
              Approve
            </button>
          )}
          {pending.acceptedAnswers.includes("reject") && (
            <button
              className="btn-ghost"
              disabled={disabled}
              onClick={() => onAnswer(pending, { kind: "approval", decision: "reject" })}
            >
              Reject
            </button>
          )}
        </div>
      </div>
    );
  }

  const toggle = (questionId: string, optionId: string, multiple: boolean) => {
    setSelected((prev) => {
      const current = prev[questionId] ?? [];
      if (!multiple) return { ...prev, [questionId]: [optionId] };
      return {
        ...prev,
        [questionId]: current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId],
      };
    });
  };

  const canSubmit = pending.questions.every(
    (q) => (selected[q.id]?.length ?? 0) > 0 || (texts[q.id]?.trim().length ?? 0) > 0,
  );

  return (
    <div className="pending-card">
      <p className="pending-prompt">❓ {pending.prompt}</p>
      {pending.questions.map((q) => (
        <div key={q.id} className="question">
          <p className="question-text">{q.text}</p>
          <div className="option-list">
            {q.options.map((option) => {
              const active = (selected[q.id] ?? []).includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  className={active ? "option active" : "option"}
                  disabled={disabled}
                  onClick={() => toggle(q.id, option.id, q.multiple)}
                >
                  <strong>{option.label}</strong>
                  {option.description && <span>{option.description}</span>}
                </button>
              );
            })}
          </div>
          {q.allowText && (
            <input
              className="question-free-text"
              placeholder="Or type your own answer…"
              value={texts[q.id] ?? ""}
              disabled={disabled}
              onChange={(e) => setTexts((prev) => ({ ...prev, [q.id]: e.target.value }))}
            />
          )}
        </div>
      ))}
      <div className="pending-actions">
        <button
          className="btn-primary"
          disabled={disabled || !canSubmit}
          onClick={() =>
            onAnswer(pending, {
              kind: "answers",
              answers: pending.questions.map((q) => ({
                question_id: q.id,
                selected_option_ids: selected[q.id] ?? [],
                ...(texts[q.id]?.trim() ? { text: texts[q.id].trim() } : {}),
              })),
            })
          }
        >
          Continue
        </button>
      </div>
    </div>
  );
}
