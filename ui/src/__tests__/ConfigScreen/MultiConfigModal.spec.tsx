import React from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";
import MultiConfigModal from "../../containers/ConfigScreen/MultiConfigModal";
import localeTexts from "../../common/locale/en-us";

const T = localeTexts.ConfigFields.accModal;
const open = () => {
  const add = jest.fn();
  const close = jest.fn();
  const props: any = {
    handleMultiConfig: add,
    multiConfigData: { europe: {} },
    closeModal: close,
  };
  render(<MultiConfigModal {...props} />);
  const type = (value: string) => {
    fireEvent.change(screen.getByPlaceholderText(T.textPlaceholder), {
      target: { value },
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });
  };
  return {
    add,
    close,
    type,
    button: () =>
      screen.getByText(T.addBtn).closest("button") as HTMLButtonElement,
  };
};
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("naming a new configuration", () => {
  it("adds a new name, trimmed, and closes", () => {
    const { add, close, type, button } = open();
    expect(button()).toBeDisabled();
    type(" asia_2-new ");
    fireEvent.click(button());
    expect(add).toHaveBeenCalledWith("asia_2-new");
    expect(close).toHaveBeenCalled();
  });

  it.each([
    ["europe", T.duplicateError],
    ["legacy_config", T.legacyNameError],
    ["a".repeat(51), T.nameLengthError],
  ])("refuses %s and says why, until it is corrected", (value, message) => {
    const { type, button } = open();
    const shown = () =>
      document.body.textContent
        ?.replace(/\s+/g, " ")
        .includes(message.replace(/\s+/g, " "));
    type(value);
    expect(shown()).toBe(true);
    expect(button()).toBeDisabled();
    type("fine");
    expect(shown()).toBe(false);
    expect(button()).toBeEnabled();
  });

  // Known bug MKT-23240: "null" is refused with a message, but the button still works. Turn this into a normal
  // test when it is fixed.
  it.each(["null", "undefined"])(
    "known bug MKT-23240: %s shows the message, but can still be added",
    (value) => {
      const { type, button } = open();
      type(value);
      expect(screen.getByText(T.nullundefinedError)).toBeInTheDocument();
      expect(() => expect(button()).toBeDisabled()).toThrow();
    }
  );
});
