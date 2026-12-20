"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "./ui-icon";

type PickerProps = {
  label: string;
  name: string;
  value: string;
  choices: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (choice: string) => void;
};

export function SearchPicker({ label, name, value, choices, placeholder, disabled, onChange }: PickerProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const open = query !== null && !disabled;
  const needle = query?.trim().toLowerCase();
  const matches = needle ? choices.filter((choice) => choice.toLowerCase().includes(needle)) : ["", ...choices];
  const active = matches[index];

  function choose(choice: string) {
    setQuery(null);
    if (value !== choice) onChange(choice);
  }

  return (
    <div className="picker">
      <label htmlFor={id}>{label}</label>
      <select
        name={name}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{placeholder}</option>
        {value && !choices.includes(value) && <option>{value}</option>}
        {choices.map((choice) => (
          <option key={choice}>{choice}</option>
        ))}
      </select>
      <div className="picker-input">
        <input
          id={id}
          ref={field}
          role="combobox"
          autoComplete="off"
          disabled={disabled}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id + "-list" : undefined}
          aria-activedescendant={open && active !== undefined ? id + "-" + index : undefined}
          value={open ? query : value}
          placeholder={open && value ? value : placeholder}
          onFocus={() => {
            setQuery("");
            setIndex(0);
          }}
          onClick={() => {
            if (!open) {
              setQuery("");
              setIndex(0);
            }
          }}
          onChange={(event) => {
            setIndex(0);
            setQuery(event.target.value);
          }}
          onBlur={() => {
            const exact = choices.find((choice) => choice.toLowerCase() === needle);
            if (needle && (exact || matches.length === 1)) choose(exact ?? matches[0]);
            else setQuery(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setQuery(null);
              return;
            }
            if (open && event.key === "Enter") {
              event.preventDefault();
              if (active !== undefined) choose(active);
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) setQuery("");
              const next = Math.max(0, Math.min(matches.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
              setIndex(next);
              list.current?.children[next]?.scrollIntoView?.({ block: "nearest" });
            }
          }}
        />
        {value && !disabled ? (
          <button
            type="button"
            className="clear-choice"
            aria-label={"Clear " + label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              choose("");
              field.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        ) : (
          <Icon name="down" />
        )}
      </div>
      {open && (
        <ul id={id + "-list"} ref={list} role="listbox" aria-label={label}>
          {matches.map((choice, i) => (
            <li
              role="option"
              aria-selected={value === choice}
              id={id + "-" + i}
              key={choice}
              className={index === i ? "highlight" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(choice)}
            >
              {choice || placeholder}
            </li>
          ))}
          {!matches.length && <li role="presentation">No matches</li>}
        </ul>
      )}
    </div>
  );
}
