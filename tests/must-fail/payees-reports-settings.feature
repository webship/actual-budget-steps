@must-fail
Feature: Payee, rule, schedule, report and settings assertions that must fail
  Each scenario asserts something that is not true on the sample budget; its last step must fail with the message
  its description announces and a hint. tests/check-must-fail.js runs them. They only read the budget.

  Background:
    Given I sign in to the budget server as "administrator"
    And I open the budget file "Household Sample"

  Scenario: A payee the budget does not have
    Fails with: The payees list does not show "Yacht Club".
    Then the payees list should show "Yacht Club"

  Scenario: A wrong count of rules
    Fails with: The payee "City Transit" has 1 rule(s), not 3.
    Then the payee "City Transit" should have 3 rules

  Scenario: A rule the budget does not have
    Fails with: The rules list shows no rule "payee is Harbor Cafe" that does "set category to Rent".
    Then the rules list should show a rule "payee is Harbor Cafe" that does "set category to Rent"

  Scenario: A schedule the budget does not have
    Fails with: The schedules list shows no schedule with name Yacht berth.
    Then the schedules list should show a schedule:
      | name | Yacht berth |

  Scenario: A page the app does not have
    Fails with: The app has no page "Investments".
    When I switch to the "Investments" page

  Scenario: A card the reports page does not show
    Fails with: The reports page shows no "Crystal Ball" card.
    When I switch to the "Reports" page
    Then the reports page should show the "Crystal Ball" card

  Scenario: A wrong net worth
    Fails with: The "Net Worth" card does not show "1,000,000.00".
    When I switch to the "Reports" page
    Then the "Net Worth" report card should show "1,000,000.00"

  Scenario: A text the report does not show
    Fails with: The report does not show "Lottery winnings".
    When I switch to the "Reports" page
    And I open the "Net Worth" report from its card
    Then the report should show "Lottery winnings"

  Scenario: A wrong number format
    Fails with: The "Number format" setting is "1,000.33", not "1 000,33".
    Then the formatting option "Number format" should be "1 000,33"

  Scenario: A section the settings do not show
    Fails with: The settings show no "Horoscope" section.
    When I switch to the "General" page
    Then the settings should show the "Horoscope" section

  Scenario: Signed in, not on the sign-in page
    Fails with: The sign-in page is not shown.
    Then I should be on the sign-in page of the budget server

  Scenario: A right password said to be refused
    Fails with: The sign-in was not refused with "Invalid password".
    When I sign out of the budget server
    And I sign in to the budget server as "administrator"
    Then the sign-in should be refused with "Invalid password"
