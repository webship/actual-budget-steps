@reports
Feature: Reports and settings
  As someone who keeps the household budget
  I want to see my net worth and cash flow, and the budget formatted my way
  So that I can read where the money went

  Scenario: The reports page of the sample budget
    Given I sign in to the budget server as "administrator"
    And I open the budget file "Household Sample"
    When I switch to the "Reports" page
    Then the reports page should show the "Net Worth" card
    And the reports page should show the "Cash Flow" card
    And the "Net Worth" report card should show "24,287.30"
    When I open the "Net Worth" report from its card
    Then the report should show "Net worth:"
    And the report should show "24,287.30"

  Scenario: The cash flow report
    Given I sign in to the budget server as "administrator"
    And I open the budget file "Household Sample"
    When I switch to the "Reports" page
    And I open the "Cash Flow" report from its card
    Then the report should show "Income:"
    And the report should show "Expenses:"

  Scenario: A new budget's reports follow its accounts
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Reports Practice"
    And I add the account "Everyday Checking" with a balance of "1,000.00"
    When I switch to the "Reports" page
    Then the "Net Worth" report card should show "1,000.00"

  Scenario: The settings of the sample budget
    Given I sign in to the budget server as "administrator"
    And I open the budget file "Household Sample"
    When I switch to the "General" page
    Then the settings should show the "Formatting" section
    And the settings should show the "Themes" section
    And the formatting option "Number format" should be "1,000.33"

  Scenario: Change the number format of a budget
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Settings Practice"
    And I add the account "Everyday Checking" with a balance of "1500"
    When I choose "1.000,33" for the formatting option "Number format"
    Then the formatting option "Number format" should be "1.000,33"
    And the account "Everyday Checking" should have a balance of "1.500,00"
