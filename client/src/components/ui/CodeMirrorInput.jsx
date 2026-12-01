import { useCallback, useEffect, useState } from 'react';

export function CodeMirrorInput({
  inputRef,
  code,
  caretPos,
  onCaretChange,
  onChange,
  ariaLabel,
  enterKeyHint = 'done',
  autoComplete = 'off',
  maxLength,
  readOnly = false,
  locked = false,
  trackingClass = 'tracking-[0.14em]',
  indentInputClass = '',
  indentMirrorClass = '',
  wrapperClassName = 'relative flex-1 min-w-0',
  inputBoxClassName = '',
  mirrorBoxClassName = 'px-4',
  mirrorTextColor = 'text-[#1E202B]',
  caretBgClass = 'bg-[#1E202B]/45'
}) {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (locked) {
      setFocused(false);
      if (document.activeElement === inputRef?.current) inputRef.current.blur();
      return;
    }
    setFocused(document.activeElement === inputRef?.current);
  }, [inputRef, locked]);

  const syncCaret = useCallback(() => {
    if (locked) return;
    const el = inputRef?.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    onCaretChange?.(start === end ? start : null);
  }, [inputRef, locked, onCaretChange]);

  const cursorIndex = caretPos ?? code.length;

  return (
    <div className={wrapperClassName}>
      <input
        ref={inputRef}
        type="text"
        inputMode="text"
        enterKeyHint={enterKeyHint}
        maxLength={maxLength}
        autoComplete={autoComplete}
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        autoFocus={!locked}
        readOnly={readOnly || locked}
        tabIndex={locked ? -1 : undefined}
        aria-label={ariaLabel}
        value={code}
        onChange={(e) => {
          if (locked) return;
          onChange?.(e);
        }}
        onMouseDown={(e) => {
          if (locked) e.preventDefault();
        }}
        onFocus={(e) => {
          if (locked) {
            e.target.blur();
            setFocused(false);
            return;
          }
          setFocused(true);
          syncCaret();
        }}
        onBlur={() => setFocused(false)}
        onSelect={syncCaret}
        onKeyUp={syncCaret}
        onClick={(e) => {
          if (locked) {
            e.preventDefault();
            return;
          }
          e.stopPropagation();
          syncCaret();
        }}
        className={`w-full h-16 rounded-[18px] border-2 ${inputBoxClassName} outline-none no-underline text-center font-medium text-[26px] sm:text-[28px] leading-none ${trackingClass} ${indentInputClass} uppercase text-transparent caret-transparent cursor-default ${locked ? 'pointer-events-none select-none' : 'select-text'}`}
      />

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${mirrorBoxClassName} flex items-center justify-center overflow-hidden`}
      >
        <span
          className={`relative inline-flex items-center font-medium text-[26px] sm:text-[28px] leading-none ${trackingClass} ${indentMirrorClass} uppercase whitespace-pre ${mirrorTextColor}`}
        >
          <span>{code.slice(0, cursorIndex)}</span>
          {!locked && focused && caretPos !== null && (
            <span className="relative flex items-center w-0 h-[1.08em]">
              <span
                className={`absolute -left-[0.75px] w-[1.5px] h-full rounded-full ${caretBgClass}`}
              />
            </span>
          )}
          <span>{code.slice(cursorIndex)}</span>
        </span>
      </div>
    </div>
  );
}
