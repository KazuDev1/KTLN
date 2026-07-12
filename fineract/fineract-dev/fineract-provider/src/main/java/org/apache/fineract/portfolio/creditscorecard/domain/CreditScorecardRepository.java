/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CreditScorecardRepository
        extends JpaRepository<CreditScorecard, Long>, JpaSpecificationExecutor<CreditScorecard> {

    // Required by CreditScorecardWritePlatformServiceImpl.assessCreditRisk - DO NOT REMOVE
    Optional<CreditScorecard> findByLoanId(Long loanId);
    
    @Query("SELECT c FROM CreditScorecard c WHERE c.loan.id = :loanId ORDER BY c.id DESC")
    List<CreditScorecard> findByLoanIdOrderByIdDesc(@Param("loanId") Long loanId);
    
    default Optional<CreditScorecard> findLatestByLoanId(Long loanId) {
        List<CreditScorecard> scorecards = findByLoanIdOrderByIdDesc(loanId);
        return scorecards.isEmpty() ? Optional.empty() : Optional.of(scorecards.get(0));
    }
}
