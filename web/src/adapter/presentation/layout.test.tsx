import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import type { Session } from "../../shared/session";
import { Page, Sidebar } from "./layout";

const session: Session = {
  user: { name: "Test user" },
  tenant: { id: "tenant-1", name: "Test tenant" },
  isSuperAdmin: false,
  permissions: ["manageUsers"],
  tenants: [],
};

const expectedUsersNodes = [
  '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>',
  '<path d="M16 3.128a4 4 0 0 1 0 7.744"></path>',
  '<path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>',
  '<circle cx="9" cy="7" r="4"></circle>',
];

function usersIconNodes(markup: string) {
  return markup.match(/<(?:path|circle)[^>]*><\/[^>]+>/g);
}

function usersLinkMarkup(markup: string) {
  return markup.match(/<a[^>]*href="\/users"[\s\S]*?<\/a>/)?.[0] ?? "";
}

function usersPageHeadingMarkup(markup: string) {
  return markup.match(/<h1[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "";
}

it("renders the users icon in the sidebar link and users page heading", () => {
  const sidebarMarkup = renderToStaticMarkup(
    <MemoryRouter>
      <Sidebar
        open={false}
        session={session}
        pathname="/users"
        onTenantChange={() => {}}
      />
    </MemoryRouter>,
  );
  const pageMarkup = renderToStaticMarkup(<Page title="利用者">Content</Page>);

  expect(sidebarMarkup).toContain('href="/users"');
  expect(usersIconNodes(usersLinkMarkup(sidebarMarkup))).toEqual(
    expectedUsersNodes,
  );
  expect(usersIconNodes(usersPageHeadingMarkup(pageMarkup))).toEqual(
    expectedUsersNodes,
  );
});
