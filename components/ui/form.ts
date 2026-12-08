// Shared form and button styles. They come from the component kit (Field.tsx, Button.tsx),
// so screens that still use the class strings look the same as the components.
import { buttonCls } from "./Button";
import { fieldCls, fieldLabelCls } from "./Field";

export const labelCls = fieldLabelCls;
export const inputCls = fieldCls;
export const selectCls = `${fieldCls} px-3`;
export const primaryBtn = buttonCls({ variant: "primary", size: "lg", full: true });
/** Same as primaryBtn: the navy gradient is retired */
export const gradientBtn = primaryBtn;
export const dangerBtn = buttonCls({ variant: "dangerSoft", size: "md", full: true });
