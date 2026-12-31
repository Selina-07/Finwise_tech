
# FinWise – Smart Personal Finance Management Platform

## About FinWise
- FinWise is a smart personal finance management platform designed to help individuals understand, manage, and improve their financial well-being.
- Brings income, expenses, savings, debts, recurring payments, and financial goals together in one platform.
- Goes beyond basic expense tracking by identifying spending patterns, highlighting potential financial risks, and providing insights for better financial decisions.
- Helps users gain better control over their money through financial analysis, forecasting, and personalised recommendations.

## Problem Statement
- Individuals often manage their finances across multiple applications, spreadsheets, and manual records.
- Lack of a unified financial overview makes it difficult to understand spending behaviour and financial commitments.
- Recurring subscriptions, EMIs, and upcoming payments can go unnoticed, leading to unnecessary expenses and missed payments.
- Limited visibility into future cash flow makes financial planning and saving more challenging.
- FinWise addresses these challenges through a unified platform that transforms financial data into meaningful insights and actionable recommendations.

## Key Features

### 1. Financial Dashboard
- Provides a consolidated overview of the user's financial position.
- Displays income, expenses, available balance, and savings.
- Presents important financial information through visual summaries and charts.

### 2. Transaction Management
- Allows users to record and manage income and expenses.
- Supports transaction categorisation.
- Provides transaction search and filtering.
- Supports importing financial records through CSV, Excel, TXT, and JSON files.
- Allows transaction data to be exported in CSV format.

### 3. Spending Analysis
- Analyses spending patterns across different categories.
- Provides month-wise and year-wise spending comparisons.
- Identifies unusual increases in expenses.
- Highlights possible duplicate transactions.
- Detects changes in recurring payment amounts.
- Identifies potentially unnecessary or unused recurring expenses.

### 4. Smart Cash Flow Forecasting
- Estimates future account balances using existing financial records.
- Provides a 90-day cash flow projection.
- Highlights potential cash shortages.
- Identifies periods with higher financial commitments.
- Helps users understand how upcoming expenses may affect their available balance.

### 5. Savings Goals
- Allows users to create and manage financial savings goals.
- Tracks progress towards individual goals.
- Analyses savings capacity based on available financial surplus.
- Helps users understand the time and amount required to achieve their targets.

### 6. Debt and EMI Management
- Provides an overview of existing loans and financial liabilities.
- Analyses EMI commitments and repayment requirements.
- Calculates relevant loan and repayment metrics.
- Helps users understand their debt burden and repayment position.

### 7. Recurring Payments and Autopay Management
- Tracks recurring expenses such as subscriptions, bills, and EMIs.
- Use **Autopay → Add payment** to enter payments manually. Statement imports leave payments and loans unchanged. Loans entered in Debts still sync their EMIs.
- New subscriptions default to **Every 30 days**. Enter the original purchase date to preview the next renewal and reminder. A 1 December start renews on 31 December and 30 January, with reminders on 30 December and 29 January.
- Existing monthly and yearly schedules keep their calendar dates. To convert a subscription, edit it and select **Every 30 days**.
- Verify **Reminder emails** and keep the server running. Starting at 9 AM in your verified time zone, one email covers tomorrow’s renewals and outstanding personal repayments. Changes after that day's email are visible in the app.
- Monitors upcoming payment and renewal dates.
- Provides reminders for upcoming financial commitments.
- Highlights unused subscriptions and potential savings from cancelling them.
- Supports browser-based and email reminder functionality.

### Borrowed & Lent

Use the word **Lend** for a loan (debit = lent, credit = borrowed) or **Repay** for a repayment (debit = repaid, credit = recovered). Use signed amounts or explicit debit/credit columns. Existing records are scanned without changing saved balances. Re-import statements to recover notes missing from older imports.

Open a person’s history to edit a name or repayment date. Matching uses the oldest open amount in the same direction for that name. Give different people unique aliases. In **Transactions → Category**, choose a transfer type, **Edit details** to correct a person or due date, or a regular category to remove the transfer classification. **Use keywords** restores automatic detection. A new manual transfer affects cash once. Updates to an existing classification never move money. Personal repayments in reminder emails include amounts and direction only.

### 8. Financial Health Analysis
- Evaluates the user's financial position using available financial data.
- Generates a financial health score.
- Provides insights into spending, savings, debt, and financial commitments.
- Helps users identify areas that require financial improvement.

### 9. What-If Financial Simulator
- Allows users to evaluate hypothetical financial decisions.
- Simulates the impact of additional loans and unexpected expenses.
- Estimates changes in EMIs, available surplus, and future cash flow.
- Helps users assess the potential affordability and financial risks of a decision before committing to it.

### 10. Financial Assistant
- Provides a built-in assistant for financial queries.
- Answers questions using the user's available financial records.
- Provides insights into expenses, savings, debts, upcoming payments, and financial risks.
- Offers basic budgeting suggestions and affordability assessments.

## Technology Stack

### Frontend
- HTML5 – Application structure.
- CSS3 – Styling and responsive interface.
- JavaScript – Client-side functionality and financial interactions.
- Chart.js – Financial data visualisation.
- SheetJS – Spreadsheet file import functionality.

### Backend
- Node.js – Server-side runtime environment.
- Native Node.js HTTP module – Backend server and API handling.
- SQLite – Database management and persistent storage.
- JavaScript – Financial calculations, data processing, and application logic.

### Security
- User registration and authentication.
- Password hashing instead of plaintext password storage.
- Server-side session management.
- Login rate limiting.
- User-specific financial data storage.
- Secure session cookie handling for HTTPS deployments.

## System Requirements
- Node.js version 22.13.0 or higher.
- npm.
- Modern web browser.
- Internet connection for externally loaded chart and spreadsheet libraries.

## Installation and Setup

### 1. Clone the Repository
```bash
git clone https://github.com/Selina-07/Finwise_tech.git
```

### 2. Navigate to the Project Directory
```bash
cd Finwise_tech
```

### 3. Start the Application
```bash
npm start
```

### 4. Access FinWise
- Open the following URL in your browser:
  - http://localhost:8787
- Register a new account or log in using your existing credentials.
- Start managing your finances through the dashboard.

## Running Tests
- Execute the following command to run the project's automated tests:
```bash
npm test
```

## Project Structure
- `finwise.html` – Main application interface.
- `login.html` – Login and registration interface.
- `login.css` – Authentication page styling.
- `login.js` – Authentication interface functionality.
- `dashboard.css` – Main dashboard styling.
- `dashboard.js` – Dashboard and financial data handling.
- `finance.js` – Core financial calculations and analysis.
- `cashflow-page.js` – Cash flow forecasting functionality.
- `goals.js` – Savings goal calculations and analysis.
- `goals-page.js` – Savings goals interface.
- `debt.js` – Debt and EMI calculations.
- `debts-page.js` – Debt management interface.
- `health-page.js` – Financial health analysis interface.
- `reminders.js` – Recurring payment and reminder services.
- `reminder-settings.js` – Reminder configuration interface.
- `auth.js` – User authentication and session management.
- `db.js` – SQLite database initialisation and management.
- `server.js` – Backend server and API endpoints.
- `storage.js` – Client-side financial data storage utilities.
- `assets/` – Application assets and font resources.

## Project Objectives
- Simplify personal financial management through a unified platform.
- Encourage informed spending and saving decisions.
- Improve awareness of recurring financial commitments.
- Identify potential financial risks before they become problems.
- Support better financial planning through forecasting and simulations.
- Promote responsible financial habits and long-term financial well-being.

## Future Scope
- Integration with banking APIs for automated transaction synchronisation.
- Advanced AI-powered financial recommendations.
- Improved fraud and suspicious transaction detection.
- Personalised budgeting strategies based on spending behaviour.
- Enhanced financial forecasting using historical trends.
- Integration with additional financial services and payment platforms.

## Contributors
- Selina & Co
- Developed as a collaborative fintech project.

## Repository
- GitHub: https://github.com/Selina-07/Finwise_tech
