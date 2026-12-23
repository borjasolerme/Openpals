const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function PostDate({ value }: { value: string }) {
  return <time dateTime={value}>{format.format(new Date(`${value}T00:00:00Z`))}</time>;
}
