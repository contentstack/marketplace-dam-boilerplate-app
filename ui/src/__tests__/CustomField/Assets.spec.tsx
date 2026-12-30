// The custom field from the picker to the entry: what is stored when assets are added, limited and removed.
// Everything is real except the Contentstack SDK and the picker window.
import React from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";
import CustomField from "../../containers/CustomField";
import CustomFieldProvider from "../../common/providers/CustomFieldProvider";
import { MarketplaceAppContext } from "../../common/contexts/MarketplaceAppContext";
import rootConfig from "../../root_config";
import utils from "../../common/utils";
import localeTexts from "../../common/locale/en-us";

const mockModal = jest.fn();
const mockUi: Record<string, any> = {};
const mockId = (name: string) => name.toLowerCase().replace(".png", "");
const mockActions = (actions: any[], name: string) =>
  // removing is the last action, in both views
  actions.map((a, i) => (
    <button
      key={i} // eslint-disable-line react/no-array-index-key
      type="button"
      aria-label={
        i === actions.length - 1
          ? `remove ${mockId(name)}`
          : `action ${i} ${mockId(name)}`
      }
      onClick={a.action ?? a.actionOnClick}
    />
  ));
// the second cell of a row holds the name, inside a tooltip that has it as its content
const mockRowName = (cells: any) => cells[1].props.children.props.content;
jest.mock("@contentstack/venus-components", () => ({
  ...jest.requireActual("@contentstack/venus-components"),
  cbModal: (...a: any[]) => mockModal(...a),
  // A card and a row show their actions only on hover: here they are plain buttons.
  AssetCardVertical: ({ title, actions }: any) => (
    <div>
      {title}
      {mockActions(actions, title)}
    </div>
  ),
  ActionTooltip: ({ list, children }: any) => (
    <div>
      {children}
      {mockActions(list, list.length && mockRowName(children))}
    </div>
  ),
  Dropdown: (props: any) => {
    mockUi.view = props;
    return null;
  },
}));
jest.mock("@dnd-kit/core", () => ({
  ...jest.requireActual("@dnd-kit/core"),
  DndContext: (props: any) => {
    mockUi.dnd = props;
    return <div>{props.children}</div>;
  },
  DragOverlay: () => null,
}));

const asset = (id: string, extra = {}) => ({
  _id: id,
  assetName: `${id}.png`,
  assetUrl: `https://cdn.test/${id}.png`,
  ...extra,
});
const APP = rootConfig.damEnv.DAM_APP_NAME;

const open = async ({ stored = [], config = {}, field = {} }: any = {}) => {
  const setData = jest.fn();
  const appSdk: any = {
    location: {
      CustomField: {
        fieldConfig: field,
        field: { getData: () => stored, setData },
        frame: { enableAutoResizing: jest.fn(), updateHeight: jest.fn() },
        entry: { locale: "en-us" },
      },
    },
  };
  // the same object on every render, as the app gets it
  const value: any = {
    appSdk,
    appConfig: { name: "app", ...config },
    appFailed: false,
  };
  await act(async () => {
    render(
      <MarketplaceAppContext.Provider value={value}>
        <CustomFieldProvider>
          <CustomField />
        </CustomFieldProvider>
      </MarketplaceAppContext.Provider>
    );
  });
  const saved = () => setData.mock.calls[setData.mock.calls.length - 1]?.[0];
  return { ids: () => saved()?.map((a: any) => a._id), saved, setData };
};
const addButton = () => screen.getByTestId("add-btn") as HTMLButtonElement;
const openPicker = () =>
  act(async () => {
    fireEvent.click(addButton());
  });
const ORIGIN = process.env.REACT_APP_CUSTOM_FIELD_URL as string;
const fromPicker = (data: any, origin = ORIGIN) =>
  act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, origin }));
  });
const pick = (...selectedAssets: any[]) =>
  fromPicker({ message: "add", type: APP, selectedAssets });
const T = localeTexts.CustomFields;
/** The bin of an asset, then Remove in the window that asks. */
const removeAsset = async (id: string) => {
  mockModal.mockClear();
  fireEvent.click(screen.getByLabelText(`remove ${id}`));
  const { component: Ask } = mockModal.mock.calls[0][0];
  const close = jest.fn();
  const asked = render(<Ask closeModal={close} />);
  jest.useFakeTimers();
  fireEvent.click(asked.getByText(T.DeleteModal.confirmButton));
  act(() => {
    jest.advanceTimersByTime(300);
  });
  jest.useRealTimers();
  expect(close).toHaveBeenCalled();
  asked.unmount();
};
const listView = () => act(() => mockUi.view.onChange({ value: "list" }));
const drop = (active: string, over: string) =>
  act(() =>
    mockUi.dnd.onDragEnd({ active: { id: active }, over: { id: over } })
  );

let toast: jest.SpyInstance;
beforeEach(() => {
  mockModal.mockClear();
  jest.spyOn(window, "open").mockReturnValue({ focus: jest.fn() } as any);
  jest.spyOn(console, "error").mockImplementation(() => {});
  toast = jest.spyOn(utils, "toastMessage").mockImplementation(() => {});
});
afterEach(async () => {
  await fromPicker({ message: "close" });
  jest.restoreAllMocks();
});

describe("adding assets", () => {
  it("stores the picked assets after the ones already there", async () => {
    const { ids } = await open({ stored: [asset("a")] });
    await openPicker();
    await pick(asset("b"), asset("c"));
    expect(ids()).toEqual(["a", "b", "c"]);
  });

  it("does not store an asset twice", async () => {
    const { ids } = await open({ stored: [asset("a")] });
    await openPicker();
    await pick(asset("a"), asset("b"));
    expect(ids().sort()).toEqual(["a", "b"]);
  });

  it("stops at the limit of the field, says so, and turns the button off", async () => {
    const { ids } = await open({
      stored: [asset("a")],
      field: { advanced: { max_limit: 2 } },
    });
    await openPicker();
    await pick(asset("b"), asset("c"));
    expect(ids()).toEqual(["a", "b"]);
    expect(toast.mock.calls[0][0].content.error.error_message).toBe(
      localeTexts.CustomFields.assetLimit.notificationMsg
    );
    expect(addButton()).toBeDisabled();
  });

  it("opens with the button off when the entry is already full", async () => {
    await open({ stored: [asset("a")], field: { advanced: { max_limit: 1 } } });
    expect(addButton()).toBeDisabled();
  });

  it("remembers which configuration an asset came from", async () => {
    const { saved } = await open({
      config: {
        multi_config_keys: { eu: {}, us: {} },
        default_multi_config_key: "us",
      },
      field: { config_label: ["eu"] },
    });
    await openPicker();
    await pick(asset("a"));
    expect(saved()[0].cs_metadata).toEqual({ config_label: "eu" });
  });

  it("uses the default configuration when the field names none", async () => {
    const { saved } = await open({
      config: {
        multi_config_keys: { eu: {}, us: {} },
        default_multi_config_key: "us",
      },
    });
    await openPicker();
    await pick(asset("a"));
    expect(saved()[0].cs_metadata).toEqual({ config_label: "us" });
  });

  it("uses the configuration of the language, when the field has one for it", async () => {
    const { saved } = await open({
      config: {
        multi_config_keys: { eu: {}, us: {} },
        default_multi_config_key: "us",
      },
      field: {
        config_label: ["us"],
        locale: { "en-us": { config_label: ["eu"] } },
      },
    });
    await openPicker();
    await pick(asset("a"));
    expect(saved()[0].cs_metadata).toEqual({ config_label: "eu" });
  });

  it("stores only the chosen keys of an asset", async () => {
    const { saved } = await open({
      config: {
        is_custom_json: true,
        dam_keys: [
          { value: "_id" },
          { value: "assetName" },
          { value: "meta.tags" },
        ],
      },
    });
    await openPicker();
    await pick(asset("a", { meta: { tags: ["x"], owner: "me" } }));
    expect(saved()).toEqual([
      { _id: "a", assetName: "a.png", meta: { tags: ["x"] } },
    ]);
  });

  // What the picker window does with this is its own test, in SelectorPage.
  it.each([
    ["the configuration of the field", "us", { account: "acme" }],
    ["nothing, when the configuration was deleted", "gone", {}],
  ])("sends the picker %s", async (_n, label, expected) => {
    await open({
      config: {
        multi_config_keys: { us: { account: "acme" } },
        default_multi_config_key: "us",
      },
      field: { config_label: [label] },
    });
    await openPicker();
    const source = { postMessage: jest.fn() };
    const ready = new MessageEvent("message", {
      data: { message: "openedReady" },
      origin: ORIGIN,
    });
    Object.defineProperty(ready, "source", { value: source });
    await act(async () => {
      window.dispatchEvent(ready);
    });
    const [message] = source.postMessage.mock.calls[0];
    expect(message).toMatchObject({ message: "init", type: APP });
    expect(message.config.selected_config).toEqual(expected);
  });

  it.each([
    [
      "another website",
      { message: "add", type: APP, selectedAssets: [asset("x")] },
      "https://other.test",
    ],
    [
      "another app",
      { message: "add", type: "Some other app", selectedAssets: [asset("x")] },
      ORIGIN,
    ],
  ])("ignores a message from %s", async (_n, data, origin) => {
    const { ids } = await open({ stored: [asset("a")] });
    await openPicker();
    await fromPicker(data, origin);
    expect(ids()).toEqual(["a"]);
  });
});

describe("an asset whose configuration was deleted", () => {
  const stored = [
    asset("a", { cs_metadata: { config_label: "gone" } }),
    asset("b", { cs_metadata: { config_label: "us" } }),
  ];
  const config = {
    multi_config_keys: { us: {} },
    default_multi_config_key: "us",
  };
  it("stays in the entry, and shows no picture in the list", async () => {
    const { saved } = await open({ stored, config });
    listView();
    expect(document.querySelectorAll(".rowImage img")).toHaveLength(1);
    expect(document.querySelectorAll(".rowImage.noImage")).toHaveLength(1);
    expect(saved()).toEqual(stored);
  });
});

describe("opening an entry", () => {
  it("writes back exactly what was stored", async () => {
    const stored = [asset("b", { extra: { deep: [1] } }), asset("a")];
    const { saved } = await open({ stored });
    expect(saved()).toEqual(stored);
  });
  it("shows that nothing was added yet", async () => {
    await open();
    expect(screen.getByTestId("noAsset-div")).toBeInTheDocument();
  });
});

describe.each([
  ["cards", () => {}],
  ["the list", () => listView()],
])("changing the assets in %s", (_n, show) => {
  it("removes the chosen asset only", async () => {
    const { ids } = await open({
      stored: [asset("a"), asset("b"), asset("c")],
    });
    show();
    await removeAsset("b");
    expect(ids()).toEqual(["a", "c"]);
  });

  it("stores the new order after a drag, with everything the assets had", async () => {
    const { saved } = await open({
      stored: [asset("a", { note: 1 }), asset("b"), asset("c")],
    });
    show();
    drop("c", "a");
    expect(saved()).toEqual([asset("c"), asset("a", { note: 1 }), asset("b")]);
  });

  it("turns the button on again when there is room", async () => {
    await open({
      stored: [asset("a"), asset("b")],
      field: { advanced: { max_limit: 2 } },
    });
    show();
    expect(addButton()).toBeDisabled();
    await removeAsset("a");
    expect(addButton()).toBeEnabled();
  });
});

// Known bug MKT-23240: the body describes the right behaviour and fails today. This goes red when the bug is
// fixed: turn it into a normal test then.
const knownBug = (name: string, body: () => Promise<void>) =>
  it(`known bug MKT-23240: ${name}`, async () => {
    await expect(body()).rejects.toThrow(/expect\(/);
  });

knownBug(
  "an asset removed while the picker is open stays removed",
  async () => {
    const { ids } = await open({ stored: [asset("a"), asset("b")] });
    await openPicker();
    await removeAsset("a");
    expect(ids()).toEqual(["b"]);
    await pick(asset("c"));
    expect(ids()).toEqual(["b", "c"]);
  }
);
