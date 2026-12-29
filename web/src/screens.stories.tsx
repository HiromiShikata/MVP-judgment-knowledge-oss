import type { Meta, StoryObj } from "@storybook/react";
import type { ComponentType } from "react";
import { MemoryRouter } from "react-router-dom";
import {
  ConsultAnswerPage,
  ConsultHistoryPage,
  ConsultNewPage,
  CriteriaPage,
  DashboardPage,
  DocumentsPage,
  JudgmentCaseDetailPage,
  JudgmentCasesPage,
  LoginPage,
  OrganizationsPage,
  RoleDetailPage,
  RolesPage,
  SettingsPage,
  TenantsPage,
  UsersPage,
} from "./screens";

const meta = {
  title: "Screens",
  component: DashboardPage,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof DashboardPage>;
export default meta;
const story = (component: ComponentType) =>
  ({
    render: () => {
      const Screen = component;
      return <Screen />;
    },
  }) satisfies StoryObj<typeof meta>;
export const Dashboard = story(DashboardPage);
export const Login = story(LoginPage);
export const LoginSsoError: StoryObj<typeof meta> = {
  render: () => <LoginPage errorCode="sso" />,
};
export const Consultation = story(ConsultNewPage);
export const ConsultationAnswer = story(ConsultAnswerPage);
export const ConsultationHistory = story(ConsultHistoryPage);
export const JudgmentCases = story(JudgmentCasesPage);
export const JudgmentCaseDetail = story(JudgmentCaseDetailPage);
export const JudgmentCriteria = story(CriteriaPage);
export const Documents = story(DocumentsPage);
export const Users = story(UsersPage);
export const Organizations = story(OrganizationsPage);
export const Roles = story(RolesPage);
export const RoleDetail = story(RoleDetailPage);
export const Settings = story(SettingsPage);
export const Tenants = story(TenantsPage);
