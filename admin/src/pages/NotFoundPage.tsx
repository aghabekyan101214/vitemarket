import { EmptyState, LinkButton } from "@/components/ui";

export function NotFoundPage() {
  return (
    <EmptyState title="Page not found" action={<LinkButton to="/">Back to the dashboard</LinkButton>}>
      This admin page doesn't exist.
    </EmptyState>
  );
}
