@sign-in
Feature: Sign in to the budget server and open a budget file
  As someone who keeps the household budget
  I want to sign in to my budget server and open a budget file
  So that I can work on the budget from any browser

  Scenario: The sign-in opens the budget files list
    When I sign in to the budget server as "administrator"
    Then the budget files list should show "Household Sample"

  # The browser logs the refused sign-in (401) as "Failed to load resource": not the app's fault.
  @js-off
  Scenario: A wrong password is refused
    When I sign in to the budget server with the password "not-the-password"
    Then the sign-in should be refused with "Invalid password"
    And I should be on the sign-in page of the budget server

  Scenario: Open the sample budget, then go back to the list
    Given I sign in to the budget server as "administrator"
    When I open the budget file "Household Sample"
    Then the open budget file should be "Household Sample"
    When I go back to the budget files list
    Then the budget files list should show "Household Sample"

  Scenario: A new budget file is made on the server, and taken away after the scenario
    Given I sign in to the budget server as "administrator"
    When I start a new budget file "Scratch Budget"
    Then the open budget file should be "Scratch Budget"
    When I go back to the budget files list
    Then the budget files list should show "Scratch Budget"

  Scenario: The scratch budget of the scenario before is gone
    Given I sign in to the budget server as "administrator"
    Then the budget files list should not show "Scratch Budget"

  Scenario: Sign out
    Given I sign in to the budget server as "administrator"
    When I sign out of the budget server
    Then I should be on the sign-in page of the budget server
