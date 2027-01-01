import "./UsageLimitMeter.css";
export type UsageLimitItem = {
  label: string;
  used: number;
  limit: number;
  unit: string;
};

export type UsageLimitMeterProps = {
  items: UsageLimitItem[];
};

export function UsageLimitMeter({ items }: UsageLimitMeterProps) {
  return (
    <ul className="usage-limit-meter">
      {items.map((item) => (
        <li key={item.label} className="usage-limit-meter__item">
          <span className="usage-limit-meter__label">{item.label}</span>
          <meter
            className="usage-limit-meter__bar"
            min={0}
            max={item.limit}
            value={Math.min(item.used, item.limit)}
          />
          <span className="usage-limit-meter__count">
            {item.used.toLocaleString("ja-JP")} /{" "}
            {item.limit.toLocaleString("ja-JP")} {item.unit}
          </span>
          {item.used >= item.limit && (
            <span className="usage-limit-meter__reached">上限</span>
          )}
        </li>
      ))}
    </ul>
  );
}
