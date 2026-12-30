# FinWise
### Personal Financial Intelligence Platform

**Track:** FinTech & Personal Finance  
---

## Run the dashboard locally

Use Node.js 22.13 or newer. The dashboard and SQLite backend use built-in Node modules. No package installation is needed.

```sh
node server.js
```

Open [FinWise on this computer](http://127.0.0.1:8787/). The server listens on the loopback interface. Set the `PORT` environment variable to change the port. Run `node --test` to check the dashboard and API.

Create an account on first use. Each account has its own tracker, which starts empty. Add transactions, set your bank balance or import a statement. **Manage data** contains backup, restore and reset controls.

To deploy, set `PUBLIC_URL` to your HTTPS address and `DATA_DIR` to a folder on a persistent disk.

### Subscription email reminders

FinWise can email the signed-in account one day before a subscription renews. In-app alerts and browser notifications remain independent.

1. The server operator needs a [verified sending domain](https://resend.com/docs/dashboard/domains/introduction) and a [Resend API key](https://resend.com/api-keys). Copy `.env.example` to `.env` beside `server.js`. Set `RESEND_API_KEY` and `FINWISE_FROM_EMAIL` (a sender address on that domain). Keep the key on the server. Git ignores `.env`.
2. Start the server with `node --env-file=.env server.js`. A hosted server can use the same two environment variables with `node server.js`.
3. Sign in and go to **Autopay → Subscription emails → Send verification code**. Enter the six digits sent to your account email within ten minutes, then select **Verify and enable**. Use **Turn off emails** at any time to stop.

The server checks for renewals at 9 AM in the browser time zone recorded during setup. A reminder for a subscription due on the 15th goes out on the 14th. Subscriptions due together share one email. Monthly and yearly subscriptions use the last day of shorter months when needed. Cancelled subscriptions, bills and EMIs are excluded. Unchecking **In use** does not cancel a subscription.

The browser can be closed. Keep the server running and online. If it restarts after 9 AM, it can catch up that day. It skips expired reminders. Email delivery uses [Resend](https://resend.com/docs/api-reference/emails/send-email), which receives the recipient address and message contents including subscription names, amounts and due dates. Without both server settings, Autopay shows email as unavailable.

### Moving existing data

Opening `finwise.html` directly still uses the original browser storage. Keep the JavaScript, CSS, and `assets` files beside it. To move records from that version to SQLite, open the file in the same browser and profile you used before. Choose **Manage data → Download backup**. Then open the local server and choose **Manage data → Restore backup**. This includes goals, loans, recurring payments, scenarios and balances alongside transactions. Records from an earlier single-user database go to the first account you create.

### Storage and scope

This first redesign covers Dashboard. The other nine sections retain their forms and share the tracker. The month selector filters income, expenses, category spending and recent transactions. The bank balance, debt, goal savings, health score and upcoming payments always describe the current tracker.

The backend stores accounts and their trackers in `data/finwise.sqlite`. Passwords are hashed with scrypt. The database is not encrypted and there is no password reset. Protect the database file and downloaded JSON backups. The dashboard charts and JSON imports run offline. Other statement formats and the existing Cash flow chart load their original libraries from cdnjs on demand.

`GET /api/dashboard` returns the saved tracker, revision number and summary. `PUT /api/dashboard` accepts a JSON object with `state` and its last known `revision`. A stale revision returns HTTP 409. Save a backup of your unsaved edits before reloading if this happens.

### Debt & EMI tracker

The Debts page records loans, marks each month's EMI as paid (splitting it into interest and principal), compares repayment strategies and shows how another loan would change disposable income. A loan with a due day also appears in Autopay and the cash-flow forecast. Loan data is saved with the tracker through `PUT /api/dashboard`. `GET /api/debts` returns the server's debt analysis. Figures are estimates: interest is calculated monthly on the outstanding balance, so a lender's statement can differ.

### Financial health tracker

The Health page scores five factors out of 100: savings rate (25), debt-to-income (25), emergency fund (20), savings consistency (15) and spending habits (15). It lists current risks, suggests improvements and saves one score a month so progress can be compared. `GET /api/health` returns the score, factors and saved history. The score is a guide based on simple rules, not financial advice.

### Savings goal tracker

The Goals page records money saved towards each goal, works out the monthly amount still needed, and checks all goals against the monthly surplus, giving the nearest deadline first call on it. Goals that do not fit get a longer suggested timeline. Adding savings does not change the bank balance. `GET /api/goals` returns the same analysis.

The sections below describe the broader project and planned features.

## 1. Project Overview

FinWise is a personal financial intelligence platform designed to simplify the way individuals manage, monitor, and plan their finances.

Managing personal finances involves several activities, including tracking income and expenses, monitoring recurring payments, managing EMIs, maintaining savings goals, and planning for future expenses. However, this information is often distributed across multiple financial applications, making it difficult to understand one's overall financial position.

FinWise addresses this challenge by bringing these financial activities together within a unified platform. It analyses financial data, identifies spending patterns, monitors upcoming commitments, and provides insights that help users make informed financial decisions.

Unlike conventional expense-tracking applications that primarily focus on recording past transactions, FinWise also aims to provide a forward-looking view of personal finances through cash-flow predictions, financial simulations, and personalised recommendations.

## 2. Problem Statement

Individuals often face difficulties managing their finances due to fragmented financial information and limited visibility into their future financial commitments.

The major challenges include:

- **Fragmented Financial Information:** Income, expenses, savings, loans, and subscriptions are managed through different platforms, making it difficult to obtain a consolidated financial overview.
- **Limited Spending Awareness:** Users may not recognise unnecessary spending or changes in their spending patterns until they review their monthly expenses.
- **Unnoticed Recurring Payments:** Subscription renewals and automatic deductions can go unnoticed, resulting in unexpected expenses.
- **Lack of Financial Predictability:** Traditional expense trackers provide historical information but offer limited visibility into upcoming expenses and future account balances.
- **Difficulty in Financial Planning:** Managing savings goals, EMIs, and monthly budgets independently makes it difficult to plan finances effectively.
- **Uncertainty in Financial Decisions:** Users often lack a way to evaluate how an additional expense or financial commitment could affect their existing plans.

## 3. Proposed Solution

FinWise provides a unified platform that combines financial tracking, intelligent analysis, and predictive planning.

The system is designed to:

- Consolidate financial information into a single dashboard.
- Categorise and analyse transactions to identify spending behaviour.
- Track recurring payments, subscriptions, and EMI commitments.
- Estimate future cash flow based on available financial data.
- Monitor savings goals and overall financial progress.
- Simulate possible financial decisions before users make them.
- Provide personalised financial insights through an AI-powered assistant.

By connecting these functionalities, FinWise aims to help users understand their current financial position while preparing for upcoming financial requirements.

## 4. Key Features

### 4.1 Unified Financial Dashboard

Provides a consolidated view of the user's financial position.

- Displays total income, expenses, savings, and available balance.
- Provides monthly financial summaries.
- Presents important financial information through visual charts and indicators.
- Displays upcoming payments and financial commitments.
- Allows users to monitor their financial activities from a single interface.

### 4.2 Smart Spending Intelligence

Analyses transaction history to provide a clearer understanding of spending behaviour.

- Automatically categorises transactions into relevant expense categories.
- Generates category-wise and monthly spending summaries.
- Identifies frequently used spending categories.
- Highlights unusual expenses and increasing spending trends.
- Provides insights into potential overspending.
- Suggests areas where expenses can be reduced.

### 4.3 Subscription and Autopay Management

Helps users identify and manage recurring financial deductions.

- Detects recurring transactions and subscription payments.
- Maintains a list of active recurring commitments.
- Tracks upcoming renewal dates and automatic deductions.
- Provides alerts for approaching payment dates.
- Highlights potentially unnecessary or unused subscriptions.

### 4.4 Predictive Cash Flow Analysis

One of the primary features of FinWise is its ability to provide an estimated view of the user's future financial position.

Instead of limiting financial analysis to past transactions, this feature uses available financial records and upcoming commitments to estimate future cash flow.

- Estimates upcoming income and expenses.
- Predicts possible account balances over a selected period.
- Considers recurring payments, EMIs, and known financial commitments.
- Identifies periods where available funds may become insufficient.
- Provides early warnings about possible cash-flow shortages.
- Helps users plan expenses based on their expected financial position.

### 4.5 Savings Goals and Progress Tracking

Allows users to create and monitor individual financial goals.

- Create savings goals with specific target amounts.
- Set target dates for achieving financial goals.
- Monitor savings progress.
- Calculate the approximate amount required to save regularly.
- Evaluate whether current savings behaviour is sufficient to meet the target.
- Provide suggestions to help users stay on track.

### 4.6 EMI and Debt Management

Provides better visibility into ongoing loans and repayment commitments.

- Maintain records of active loans and EMIs.
- Track repayment amounts and due dates.
- Display upcoming repayment commitments.
- Analyse how EMIs affect monthly available funds.
- Help users understand their existing debt obligations.
- Explore possible repayment strategies.

### 4.7 Financial Health Score

Provides an overall assessment of the user's financial management based on multiple financial indicators.

The assessment considers:

- Income and expense patterns.
- Savings consistency.
- Spending behaviour.
- Existing debt and EMI commitments.
- Progress towards financial goals.
- Ability to manage recurring expenses.

Based on these factors, the system generates a financial health score along with insights into areas that require attention.

### 4.8 What-If Financial Simulator

A key differentiating feature of FinWise that allows users to evaluate hypothetical financial situations before making actual financial decisions.

Users can modify selected financial values and understand their possible impact on their overall financial position.

Examples include:

- Evaluating the impact of making an additional purchase.
- Checking whether an additional EMI can fit within the monthly budget.
- Understanding how increasing monthly savings affects financial goals.
- Analysing the impact of an unexpected expense.
- Comparing different spending and savings scenarios.

The simulator provides estimated outcomes based on the available financial information, helping users make more informed decisions.

### 4.9 AI-Powered Financial Assistant

Provides an interactive interface through which users can understand their financial information using natural-language queries.

Users can ask questions related to:

- Monthly spending and expense categories.
- Upcoming subscriptions and EMI payments.
- Savings progress and financial goals.
- Changes in spending behaviour.
- Predicted cash flow and available balance.

The assistant uses the user's available financial information to generate relevant explanations and recommendations.

## 5. Unique Aspects of FinWise

FinWise combines several financial management capabilities that are generally handled separately in conventional expense-tracking applications.

**1. Predictive Financial Planning**

Provides an estimated view of future financial conditions rather than restricting users to historical transaction reports.

**2. Proactive Recurring Payment Monitoring**

Brings subscriptions, autopay deductions, and EMI commitments together to improve awareness of upcoming financial obligations.

**3. Interactive What-If Simulation**

Allows users to evaluate the possible financial consequences of hypothetical decisions before committing to them.

**4. Multi-Factor Financial Health Assessment**

Evaluates financial behaviour using several indicators, including spending, savings, debt, and recurring commitments, rather than relying on a single metric.

**5. Context-Aware Financial Assistance**

Connects financial insights with an AI-powered conversational interface, allowing users to ask questions and receive explanations based on their available financial data.

**6. Connected Financial Overview**

Combines daily spending, savings, subscriptions, debt, and future cash-flow estimates within one platform, providing a more complete picture of personal finances.

## 6. System Workflow

The general workflow of FinWise is as follows:

1. **User Input and Data Collection**
   - Users provide financial information or connect supported financial data sources.
   - Relevant transaction records, income details, and financial commitments are collected.

2. **Data Processing**
   - Financial records are organised and processed.
   - Transactions are categorised into appropriate expense groups.
   - Recurring payments and financial commitments are identified.

3. **Financial Analysis**
   - Spending patterns and monthly trends are analysed.
   - Savings progress and debt commitments are evaluated.
   - Important financial indicators are calculated.

4. **Prediction and Simulation**
   - Available financial data is used to estimate future cash flow.
   - Potential financial risks are identified.
   - Hypothetical financial scenarios are evaluated through the simulator.

5. **Insight Generation**
   - Relevant financial summaries and recommendations are generated.
   - The financial health assessment is updated.
   - Upcoming payment alerts and other important insights are presented.

6. **Dashboard and User Interaction**
   - Processed information is displayed through the dashboard.
   - Users can explore financial insights and interact with the AI assistant.

## 7. Proposed Technology Stack

The following technologies are considered for the development of FinWise:

### Frontend
- HTML5
- CSS3
- JavaScript
- React.js (if required)

### Backend
- Python / Node.js
- REST APIs for communication between frontend and backend services.

### Database
- MySQL / MongoDB
- Storage of user profiles, transaction records, financial goals, and payment information.

### AI and Data Analysis
- Python-based data processing.
- Machine learning models for spending analysis and cash-flow prediction.
- Natural-language processing for the AI financial assistant.

### Data Visualisation
- Chart.js / Recharts
- Graphical representation of income, expenses, savings, and financial trends.

### Integration
- Secure APIs for supported financial data sources.
- Authentication and access-control mechanisms.

*The final technology stack will reflect the tools and frameworks used in the actual implementation.*

## 8. Security and Privacy

As FinWise deals with personal financial information, data security and user privacy are important considerations.

The proposed security measures include:

- Secure user authentication.
- Encryption of sensitive financial information.
- User consent before accessing connected financial data.
- Controlled access to personal financial records.
- Secure communication between application components.
- Appropriate handling and storage of financial information.

Financial predictions and recommendations are intended to support users' financial planning and should not be considered a substitute for professional financial advice.

## 9. Future Enhancements

The platform can be extended with additional capabilities, including:

- Integration with a wider range of banking and payment platforms.
- Improved cash-flow prediction using historical financial behaviour.
- Advanced personalised budgeting recommendations.
- More accurate subscription and recurring-payment detection.
- Automated monthly and yearly financial reports.
- Multi-currency support for users managing finances across different currencies.
- Enhanced financial simulations involving multiple financial variables.
- Additional financial education and planning resources.

## 10. Project Objective

The objective of FinWise is to develop a platform that makes personal financial management more organised, understandable, and proactive.

By combining financial tracking with predictive analysis and interactive decision-support features, FinWise aims to help users gain better control over their finances and plan for future financial commitments with greater clarity.

**FinWise – From understanding your spending to planning your financial future.**

---
