@payees
Feature: Payees, rules and schedules
  As someone who keeps the household budget
  I want my payees tidy, my regular transactions categorised by rules, and my bills on a schedule
  So that entering a month takes minutes

  Scenario: The sample budget's payees, rules and schedule
    Given I sign in to the budget server as "administrator"
    And I open the budget file "Household Sample"
    Then the payees list should show "Corner Grocer"
    And the payee "City Transit" should have 1 rule
    And the payee "Harbor Cafe" should have no rules
    And the rules list should show a rule "payee is City Transit" that does "set category to Transport"
    And the schedules list should show a schedule:
      | name    | Monthly rent      |
      | payee   | Maple Lettings    |
      | account | Everyday Checking |
      | amount  | 1,200.00          |
      | status  | Scheduled         |

  Scenario: Rename a payee
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Payees Practice"
    And I add the account "Everyday Checking" with a balance of "500.00"
    And I add a transaction:
      | payee   | Corner Shop |
      | payment | 12.00       |
    When I rename the payee "Corner Shop" to "Corner Grocer"
    Then the payees list should show "Corner Grocer"
    And the payees list should not show "Corner Shop"
    When I open the account "Everyday Checking"
    Then the account should list a transaction:
      | payee   | Corner Grocer |
      | payment | 12.00         |

  Scenario: A rule categorises the next transaction of a payee
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Rules Practice"
    And I add the account "Everyday Checking" with a balance of "500.00"
    When I add a rule setting the category to "Bills" when the payee is "Bright Power Co"
    Then the rules list should show a rule "payee is Bright Power Co" that does "set category to Bills"
    When I open the account "Everyday Checking"
    And I add a transaction:
      | payee   | Bright Power Co |
      | payment | 72.30           |
    Then the account should list a transaction:
      | payee    | Bright Power Co |
      | category | Bills           |
    And the payee "Bright Power Co" should have 1 rule

  Scenario: A monthly bill on a schedule
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Schedules Practice"
    And I add the account "Everyday Checking" with a balance of "500.00"
    When I add a schedule "Gym" paying "35.00" to "Fit Club" from the account "Everyday Checking"
    Then the schedules list should show a schedule:
      | name    | Gym               |
      | payee   | Fit Club          |
      | account | Everyday Checking |
      | amount  | 35.00             |
