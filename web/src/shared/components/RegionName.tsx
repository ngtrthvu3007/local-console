import "./RegionName.css";

export function RegionName({ region }: { region: string }) {
  return <span className="console-nowrap">{region}</span>;
}
