// Forma mínima de lo que regresa events-ms en validateEvents
export interface EventSummary {
  id: number;
  title: string;
  price: number;
  date: string | Date;
}
