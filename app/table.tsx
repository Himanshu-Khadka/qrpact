import type { ReactNode } from "react";

/** A plain table. On small screens it scrolls sideways inside its own box. */
export function Table({
  label,
  head,
  width = 640,
  children,
}: {
  label: string;
  head: string[];
  width?: number;
  children: ReactNode;
}) {
  return (
    <div className="tableWrap" role="region" aria-label={label} tabIndex={0}>
      <table style={{ minWidth: width }}>
        <thead>
          <tr>
            {head.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
