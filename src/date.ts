export function formatCircloDate(value:string|Date):string{
 const date=value instanceof Date?value:new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+"T12:00:00Z":value);
 if(Number.isNaN(date.getTime()))return "";
 return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(date);
}
