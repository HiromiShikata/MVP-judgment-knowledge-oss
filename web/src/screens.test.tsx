import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { SettingsPage, UsersPage } from "./screens";

const usersIconNodes = [
  '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>',
  '<path d="M16 3.128a4 4 0 0 1 0 7.744"></path>',
  '<path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>',
  '<circle cx="9" cy="7" r="4"></circle>',
];

function firstHeadingIconNodes(markup: string, heading: string) {
  const headingMarkup = [...markup.matchAll(/<h2>([\s\S]*?)<\/h2>/g)]
    .map((match) => match[1])
    .find((content) => content.includes(heading));
  return headingMarkup?.match(/<(?:path|circle)[^>]*><\/[^>]+>/g);
}

it("renders the users icon in the users and settings card headings", () => {
  const usersMarkup = renderToStaticMarkup(
    <MemoryRouter>
      <UsersPage />
    </MemoryRouter>,
  );
  const settingsMarkup = renderToStaticMarkup(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );

  expect(firstHeadingIconNodes(usersMarkup, "テナントの Owner")).toEqual(
    usersIconNodes,
  );
  expect(firstHeadingIconNodes(settingsMarkup, "利用者")).toEqual(
    usersIconNodes,
  );
});
